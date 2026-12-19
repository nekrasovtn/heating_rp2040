#include "framebuffer.h"

#include "esphome/core/log.h"
#include "esphome/core/hal.h"

#include <algorithm>
#include <cerrno>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fcntl.h>
#include <new>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <unistd.h>

namespace esphome::boiler_panel {
static const char *const TAG = "boiler_panel.fb";

void Framebuffer::setup() {
  if (simulation_) {
    simulation_buffer_.resize(WIDTH * HEIGHT * 2);
    pixels_ = simulation_buffer_.data();
    return;
  }
  fd_ = ::open("/dev/fb0", O_RDWR | O_CLOEXEC);
  if (fd_ == -1) {
    ESP_LOGE(TAG, "Cannot open framebuffer: %s", strerror(errno));
    mark_failed();
    return;
  }
  fb_fix_screeninfo fixed{};
  fb_var_screeninfo variable{};
  if (ioctl(fd_, FBIOGET_FSCREENINFO, &fixed) != 0 ||
      ioctl(fd_, FBIOGET_VSCREENINFO, &variable) != 0 ||
      variable.xres != WIDTH || variable.yres != HEIGHT ||
      variable.bits_per_pixel != 16 || fixed.line_length < WIDTH * 2 ||
      variable.red.length != 5 || variable.green.length != 6 || variable.blue.length != 5 ||
      variable.green.offset != 5 ||
      !((variable.red.offset == 11 && variable.blue.offset == 0) ||
        (variable.red.offset == 0 && variable.blue.offset == 11))) {
    ESP_LOGE(TAG, "Unsupported framebuffer geometry or pixel format");
    ::close(fd_);
    fd_ = -1;
    mark_failed();
    return;
  }
  stride_ = fixed.line_length;
  const bool anyka = std::strncmp(fixed.id, "ak-lcd", sizeof(fixed.id)) == 0;
  // The TPP06 LCD scans out RGB565 even when ak-lcd reports BGR offsets.
  bgr_ = !anyka && variable.red.offset == 0;
  mapping_size_ = fixed.smem_len;
  pixel_offset_ = variable.yoffset * stride_ + variable.xoffset * 2;
  if (pixel_offset_ + (HEIGHT - 1) * stride_ + WIDTH * 2 > mapping_size_) {
    ESP_LOGE(TAG, "Framebuffer mapping shorter than the visible surface");
    ::close(fd_);
    fd_ = -1;
    mark_failed();
    return;
  }
  void *mapped = mmap(nullptr, mapping_size_, PROT_READ | PROT_WRITE, MAP_SHARED, fd_, 0);
  if (mapped == MAP_FAILED) {
    ESP_LOGE(TAG, "Framebuffer mmap failed: %s", strerror(errno));
    ::close(fd_);
    fd_ = -1;
    mark_failed();
    return;
  }
  pixels_ = static_cast<uint8_t *>(mapped);
  // The Anyka LCD can still scan out the boot logo while fb0 is writable.
  // Request the current viewport after LVGL has copied a complete frame.
  if (anyka) {
    if (variable.xoffset == 0 && variable.yoffset == 0) {
      presentation_mode_ = variable;
      needs_presentation_ = true;
    } else {
      ESP_LOGW(TAG, "Anyka framebuffer has unexpected offsets %u,%u", variable.xoffset, variable.yoffset);
    }
  }
}

void Framebuffer::dump_config() {
  ESP_LOGCONFIG(TAG, "320x480 RGB565 framebuffer; simulation=%s; stride=%u",
                YESNO(simulation_), static_cast<unsigned>(stride_));
  ESP_LOGCONFIG(TAG, "  Anyka LCD presentation: %s", YESNO(needs_presentation_));
}

uint8_t *Framebuffer::draw_row(int y) {
  return capturing_ ? incoming_.get() + y * WIDTH * 2 : pixels_ + pixel_offset_ + y * stride_;
}

void Framebuffer::draw_pixel_at(int x, int y, Color color) {
  if (!pixels_ || x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return;
  const uint16_t red = color.r >> 3;
  const uint16_t green = color.g >> 2;
  const uint16_t blue = color.b >> 3;
  const uint16_t packed = ((bgr_ ? blue : red) << 11) | (green << 5) | (bgr_ ? red : blue);
  std::memcpy(draw_row(y) + x * 2, &packed, 2);
  if (!capturing_) dirty_ = frame_dirty_ = true;
}

void Framebuffer::draw_pixels_internal(int x, int y, int w, int h, const uint8_t *data,
                                       display::ColorBitness bitness, bool big_endian,
                                       int x_offset, int y_offset, int x_pad) {
  if (!pixels_ || !data || w <= 0 || h <= 0) return;
  if (bitness != display::COLOR_BITNESS_565 || big_endian || bgr_ ||
      x < 0 || y < 0 || x + w > WIDTH || y + h > HEIGHT) {
    Display::draw_pixels_internal(x, y, w, h, data, bitness, big_endian, x_offset, y_offset, x_pad);
    return;
  }
  const size_t source_stride = (x_offset + w + x_pad) * 2;
  const uint8_t *source = data + y_offset * source_stride + x_offset * 2;
  uint8_t *destination = draw_row(y) + x * 2;
  const size_t destination_stride = capturing_ ? WIDTH * 2 : stride_;
  for (int row = 0; row < h; ++row) {
    std::memcpy(destination, source, w * 2);
    source += source_stride;
    destination += destination_stride;
  }
  if (!capturing_) dirty_ = frame_dirty_ = true;
}

bool Framebuffer::capture_transition() {
  if (!pixels_ || sliding_) return false;
  constexpr size_t row_bytes = WIDTH * 2;
  if (!outgoing_) outgoing_.reset(new (std::nothrow) uint8_t[row_bytes * HEIGHT]);
  if (!incoming_) incoming_.reset(new (std::nothrow) uint8_t[row_bytes * HEIGHT]);
  if (!outgoing_ || !incoming_) {
    outgoing_.reset();
    incoming_.reset();
    return false;
  }
  for (int y = 0; y < HEIGHT; ++y)
    std::memcpy(outgoing_.get() + y * row_bytes, draw_row(y), row_bytes);
  capturing_ = true;
  return true;
}

void Framebuffer::start_transition(Slide direction) {
  capturing_ = false;
  slide_ = direction;
  slide_started_ = micros();
  slide_frame_ = 0;
  sliding_ = true;
  transition_loop_.start();
}

void Framebuffer::advance_transition() {
  constexpr uint32_t fps = 60;
  constexpr uint32_t duration_us = 200000;
  constexpr size_t row_bytes = WIDTH * 2;
  const uint32_t elapsed = std::min(uint32_t(micros() - slide_started_), duration_us);
  const uint32_t frame = elapsed * fps / 1000000;
  if (frame == slide_frame_) return;
  slide_frame_ = frame;
  const bool horizontal = slide_ == Slide::LEFT || slide_ == Slide::RIGHT;
  const bool forward = slide_ == Slide::LEFT || slide_ == Slide::UP;
  const int span = horizontal ? WIDTH : HEIGHT;
  const uint32_t remaining = duration_us - elapsed;
  const int offset = span - uint64_t(span) * remaining * remaining / (uint64_t(duration_us) * duration_us);
  for (int y = 0; y < HEIGHT; ++y) {
    auto *destination = draw_row(y);
    if (horizontal) {
      const size_t shift = offset * 2;
      const size_t rest = row_bytes - shift;
      const auto *old_row = outgoing_.get() + y * row_bytes;
      const auto *new_row = incoming_.get() + y * row_bytes;
      if (forward) {
        std::memcpy(destination, old_row + shift, rest);
        std::memcpy(destination + rest, new_row, shift);
      } else {
        std::memcpy(destination, new_row + rest, shift);
        std::memcpy(destination + shift, old_row, rest);
      }
    } else {
      const int source_y = y + (forward ? offset : -offset);
      const bool incoming = source_y < 0 || source_y >= HEIGHT;
      const int row = (source_y + HEIGHT) % HEIGHT;
      std::memcpy(destination, (incoming ? incoming_ : outgoing_).get() + row * row_bytes, row_bytes);
    }
  }
  dirty_ = frame_dirty_ = true;
  record_frame();
  if (elapsed == duration_us) {
    sliding_ = false;
    transition_loop_.stop();
  }
}

float Framebuffer::frame_rate() {
  const uint32_t now = millis();
  const uint32_t duration = now - frame_period_begin_;
  const float rate = duration ? frames_ * 1000.0f / duration : 0;
  frames_ = 0;
  frame_period_begin_ = now;
  return rate;
}

void Framebuffer::record_frame() {
  if (capturing_ || !frame_dirty_) return;
  frame_dirty_ = false;
  if (needs_presentation_) presentation_pending_ = true;
  else ++frames_;
}

void Framebuffer::present() {
  if (!presentation_pending_ || fd_ < 0) return;
  const uint32_t now = millis();
  if (presentation_failed_ && now - last_presentation_attempt_ < 1000) return;
  last_presentation_attempt_ = now;

  auto viewport = presentation_mode_;
  if (ioctl(fd_, FBIOPAN_DISPLAY, &viewport) != 0) {
    if (!presentation_failed_)
      ESP_LOGW(TAG, "Cannot present frame on the Anyka LCD: %s", std::strerror(errno));
    presentation_failed_ = true;
    return;
  }
  if (presentation_failed_) ESP_LOGI(TAG, "Anyka LCD presentation recovered");
  presentation_failed_ = false;
  presentation_pending_ = false;
  ++frames_;
}

void Framebuffer::save_snapshot() {
  const char *path = getenv("TPP06_SNAPSHOT");
  if (!path || !*path) return;
  std::string tmp = std::string(path) + ".tmp";
  FILE *out = fopen(tmp.c_str(), "wb");
  if (!out) return;
  fprintf(out, "P6\n%d %d\n255\n", WIDTH, HEIGHT);
  std::vector<uint8_t> rgb(WIDTH * 3);
  for (int y = 0; y < HEIGHT; ++y) {
    for (int x = 0; x < WIDTH; ++x) {
      uint16_t p;
      std::memcpy(&p, pixels_ + y * stride_ + x * 2, 2);
      rgb[x * 3] = ((p >> 11) & 31) * 255 / 31;
      rgb[x * 3 + 1] = ((p >> 5) & 63) * 255 / 63;
      rgb[x * 3 + 2] = (p & 31) * 255 / 31;
    }
    fwrite(rgb.data(), 1, rgb.size(), out);
  }
  if (fclose(out) == 0) rename(tmp.c_str(), path);
}

void Framebuffer::loop() {
  if (sliding_) advance_transition();
  if (!simulation_) {
    present();
    return;
  }
  if (!dirty_ || millis() - last_snapshot_ < 180) return;
  last_snapshot_ = millis();
  dirty_ = false;
  save_snapshot();
}

void Framebuffer::on_shutdown() {
  transition_loop_.stop();
  if (!simulation_ && pixels_) munmap(pixels_, mapping_size_);
  if (fd_ >= 0) ::close(fd_);
  pixels_ = nullptr;
  fd_ = -1;
}

}  // namespace esphome::boiler_panel
