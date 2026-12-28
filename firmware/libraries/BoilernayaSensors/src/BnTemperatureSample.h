#pragma once
#include <stdint.h>
#include <math.h>

enum class SampleState : uint8_t { Unassigned, Waiting, Invalid, Expired, Recovering, Valid };

// Only a distinct measurement can refresh the deadline or confirm recovery.
// Store elapsed times as uint32_t even in 64-bit host simulations.
class BnTemperatureSample {
public:
    static constexpr uint32_t maxAgeMs = 6000;

    SampleState state(uint32_t now) const {
        if ((_state == SampleState::Valid || _state == SampleState::Recovering) &&
            uint32_t(now - _at) >= maxAgeMs) return SampleState::Expired;
        return _state;
    }

    void reject(SampleState reason = SampleState::Invalid) { _state = reason; }

    void accept(float value, uint32_t token, uint32_t at, uint32_t now) {
        const auto previous = state(now);
        if (uint32_t(now - at) >= maxAgeMs) { reject(SampleState::Expired); return; }
        if (_seen && token == _token) {
            _state = previous;
            return;
        }
        _token = token;
        _seen = true;
        _at = at;
        _value = value;
        _state = (previous == SampleState::Invalid || previous == SampleState::Expired)
            ? SampleState::Recovering : SampleState::Valid;
    }

    uint32_t token() const { return _token; }

    float temperature(uint32_t now) const {
        return state(now) == SampleState::Valid ? _value : NAN;
    }

private:
    uint32_t _at = 0, _token = 0;
    float _value = NAN;
    bool _seen = false;
    SampleState _state = SampleState::Waiting;
};
