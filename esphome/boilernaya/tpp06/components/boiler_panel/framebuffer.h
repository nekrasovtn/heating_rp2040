#pragma once

#include "esphome/components/display/display.h"
#include "esphome/core/helpers.h"

#include <cstddef>
#include <cstdint>
#include <linux/fb.h>
#include <memory>
#include <vector>

namespace esphome::boiler_panel {

class Framebuffer final : public display::Display {
 public:
  enum class Slide { LEFT, RIGHT, UP, DOWN };
  void set_simulation(bool value) { simulation_ = value; }
  void setup() override;
  void loop() override;
  void update() override {}
  void dump_config() override;
  void draw_pixel_at(int x, int y, Color color) override;
  display::DisplayType get_display_type() override { return display::DISPLAY_TYPE_COLOR; }
  float get_setup_priority() const override { return setup_priority::HARDWARE; }
  float frame_rate();
  void record_frame();
  bool capture_transition();
  void start_transition(Slide direction);
  bool transition_active() const { return sliding_; }
  bool ready() const { return pixels_ != nullptr; }
  void on_shutdown() override;

 protected:
  int get_width_internal() override { return 320; }
  int get_height_internal() override { return 480; }
  void draw_pixels_internal(int x, int y, int w, int h, const uint8_t *data,
                            display::ColorBitness bitness, bool big_endian,
                            int x_offset, int y_offset, int x_pad) override;

 private:
  static constexpr int WIDTH = 320;
  static constexpr int HEIGHT = 480;
  void present();
  void save_snapshot();
  void advance_transition();
  uint8_t *draw_row(int y);
  uint8_t *pixels_{nullptr};
  int fd_{-1};
  size_t mapping_size_{0};
  size_t stride_{WIDTH * 2};
  size_t pixel_offset_{0};
  bool simulation_{false};
  bool dirty_{false};
  bool frame_dirty_{false};
  bool bgr_{false};
  bool needs_presentation_{false};
  bool presentation_pending_{false};
  bool presentation_failed_{false};
  fb_var_screeninfo presentation_mode_{};
  uint32_t last_presentation_attempt_{0};
  std::vector<uint8_t> simulation_buffer_;
  std::unique_ptr<uint8_t[]> outgoing_, incoming_;
  HighFrequencyLoopRequester transition_loop_;
  Slide slide_{Slide::LEFT};
  bool capturing_{false}, sliding_{false};
  uint32_t slide_started_{0}, slide_frame_{0};
  uint32_t last_snapshot_{0};
  uint32_t frame_period_begin_{0};
  uint32_t frames_{0};
};

}  // namespace esphome::boiler_panel
