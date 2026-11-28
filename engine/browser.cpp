// SPDX-License-Identifier: GPL-3.0-only
#include "config/ParseConfig.h"
#include "config/get_key_name.h"
#include "runtime/Timeout.h"
#include "server/ServerState.h"
#include <algorithm>
#include <cmath>
#include <emscripten.h>
#include <sstream>
#include <utility>

bool set_browser_layout(std::string_view layout);

namespace {
constexpr size_t max_events = 12000;
constexpr auto max_duration = std::chrono::milliseconds(300000);
Clock::time_point clock_time;

struct TraceEvent {
  long elapsed;
  const char* type;
  const char* phase;
  std::string detail;
  int value;
};

std::vector<TraceEvent> trace;
const char* phase = "Setup";

long milliseconds(Clock::duration duration) {
  return std::lround(std::chrono::duration<double, std::milli>(duration).count());
}

std::string key_name(Key key) {
  if (auto name = get_key_name(key)) return name;
  if (is_virtual_key(key)) return "Virtual" + std::to_string(*key - *Key::first_virtual);
  auto code = std::ostringstream();
  code << "0x" << std::hex << *key;
  return code.str();
}

void push(const char* type, std::string detail = {}, int value = 0) {
  if (trace.size() >= max_events) throw std::runtime_error("The simulation emitted too many events.");
  trace.push_back({ milliseconds(clock_time.time_since_epoch()), type, phase, std::move(detail), value });
}

std::string quote(std::string_view text) {
  auto quoted = std::string("\"");
  for (unsigned char ch : text) {
    if (ch == '\\' || ch == '"') quoted += '\\';
    if (ch < 32) {
      constexpr char hex[] = "0123456789abcdef";
      quoted += "\\u00";
      quoted += hex[ch >> 4];
      quoted += hex[ch & 15];
    } else quoted += static_cast<char>(ch);
  }
  return quoted + '"';
}

class BrowserPort : public IClientPort {
public:
  explicit BrowserPort(std::vector<Config::Action> actions) : actions(std::move(actions)) {}
  Socket socket() const override { return 0; }
  Socket listen_socket() const override { return 0; }
  bool version_mismatch() const override { return false; }
  bool listen() override { return false; }
  bool accept() override { return false; }
  void disconnect() override {}
  bool send_triggered_action(int index) override {
    const auto& action = actions.at(index);
    if (action.type == Config::ActionType::toggle_active) ++pending_toggles;
    else push("action", action.value);
    return true;
  }
  bool send_virtual_key_state(Key key, KeyState state) override {
    push("virtual", key_name(key), state == KeyState::Down);
    return true;
  }
  bool send_next_key_info(const std::vector<Key>&, const DeviceDesc&) override { return false; }
  bool read_messages(MessageHandler&, std::optional<Duration>) override { return false; }

  unsigned pending_toggles = 0;

private:
  std::vector<Config::Action> actions;
};

class BrowserState : public ServerState {
public:
  BrowserState(std::unique_ptr<BrowserPort> port, BrowserPort& control)
    : ServerState(std::move(port)), control(control) {}

  void load(Config cfg, const char* window_class, const char* window_title, const char* window_path,
      const char* device_name, const char* device_id) {
    auto stages = std::vector<StagePtr>();
    auto contexts = std::vector<Stage::Context>();
    const auto can_toggle = std::any_of(cfg.actions.begin(), cfg.actions.end(), [](const auto& action) {
      return action.type == Config::ActionType::toggle_active;
    });
    if (can_toggle) inactive_contexts.push_back(0);
    device_filters = std::move(cfg.grab_device_filters);
    this->device_name = device_name;
    this->device_id = device_id;
    for (auto i = 0; i < static_cast<int>(cfg.contexts.size()); ++i) {
      auto& input = cfg.contexts[i];
      if (!contexts.empty() && input.begin_stage) {
        stages.push_back(std::make_unique<Stage>(std::move(contexts)));
        contexts.clear();
      }
      if ((can_toggle && i == 0) || input.matches(window_class, window_title, window_path))
        active_contexts.push_back(i);
      auto& context = contexts.emplace_back();
      for (auto& mapping : input.inputs)
        context.inputs.push_back({ std::move(mapping.input), mapping.output_index, mapping.source_line });
      for (auto& output : input.command_outputs)
        context.command_outputs.push_back({ std::move(output.output), output.index });
      context.outputs = std::move(input.outputs);
      context.modifier_filter = std::move(input.modifier_filter);
      context.invert_modifier_filter = input.invert_modifier_filter;
      context.device_filter = std::move(input.device_filter);
      context.device_id_filter = std::move(input.device_id_filter);
      context.fallthrough = input.fallthrough;
    }
    if (!contexts.empty()) stages.push_back(std::make_unique<Stage>(std::move(contexts)));
    on_configuration_message(std::make_unique<MultiStage>(std::move(stages)));
    on_directives_message(cfg.server_directives);
    set_device_descs({ DeviceDesc{ device_name, device_id } });
    set_active_contexts(active_contexts);
    apply_toggles();
  }

  void advance(Clock::time_point target) {
    for (auto iteration = 0; iteration < 10000; ++iteration) {
      const auto start = timeout_start_at();
      const auto timeout_due = start ? *start + std::chrono::duration_cast<Clock::duration>(timeout())
                                    : Clock::time_point::max();
      const auto flush_due = flush_scheduled_at().value_or(Clock::time_point::max());
      const auto next = std::min(timeout_due, flush_due);
      if (next > target || next == Clock::time_point::max()) {
        clock_time = target;
        return;
      }
      clock_time = std::max(clock_time, next);
      phase = "Timer";
      if (timeout_due <= clock_time) {
        const auto elapsed = clock_time - *start;
        cancel_timeout();
        translate_input(make_input_timeout_event(std::chrono::round<std::chrono::milliseconds>(elapsed)), Stage::any_device_index);
      }
      if (!flush_scheduled_at() || *flush_scheduled_at() <= clock_time) flush();
    }
    throw std::runtime_error("The simulation exceeded its timer limit.");
  }

  void feed(Key key, bool down, int amount, int elapsed) {
    const auto target = Clock::time_point(std::chrono::milliseconds(elapsed));
    if (target < clock_time || target.time_since_epoch() > max_duration)
      throw std::runtime_error("The trial contains an invalid timestamp.");
    advance(target);
    phase = down ? "Press" : "Release";
    const auto event = KeyEvent{ key, down ? KeyState::Down : KeyState::Up, static_cast<KeyEvent::value_t>(amount) };
    const auto grabbed_by_default = is_keyboard_key(key) || has_mouse_mappings();
    if (evaluate_grab_filters(device_filters, device_name, device_id, grabbed_by_default)) {
      translate_input(event, 0);
      if (!flush_scheduled_at()) flush();
    } else {
      if (down || is_mouse_wheel(key)) push("forward", key_name(key));
      on_send_key(event);
    }
  }

  void finish() {
    // Limit the input timeline independently of delayed output scheduled by it.
    advance(clock_time + max_duration);
    if (timeout_start_at() || flush_scheduled_at())
      throw std::runtime_error("Keymapper still has pending timers after five minutes of output.");
  }

private:
  void apply_toggles() {
    auto count = 0;
    while (control.pending_toggles) {
      if (++count > 100) throw std::runtime_error("Keymapper toggled too many times in one event.");
      --control.pending_toggles;
      active = !active;
      push("activation", {}, active);
      set_active_contexts(active ? active_contexts : inactive_contexts);
    }
  }

  void flush() {
    flush_send_buffer();
    apply_toggles();
  }

  BrowserPort& control;
  bool active = true;
  std::vector<int> active_contexts;
  std::vector<int> inactive_contexts;
  std::vector<GrabDeviceFilter> device_filters;
  std::string device_name;
  std::string device_id;

  bool on_send_key(const KeyEvent& event) override {
    if (is_mouse_wheel(event.key)) push("wheel", key_name(event.key));
    else push(event.state == KeyState::Up ? "up" : "down", key_name(event.key));
    return true;
  }

  void on_flush_scheduled(Duration delay) override {
    const auto ms = milliseconds(std::chrono::duration_cast<Clock::duration>(delay));
    if (ms) push("wait", {}, ms);
  }

  void on_exit_requested() override { push("action", "Stop Keymapper"); }
  void on_grab_device_filters_message(std::vector<GrabDeviceFilter>) override {}
};

std::unique_ptr<BrowserState> state;
std::string response;

template<typename Callback>
const char* result(Callback &&callback) {
  try {
    callback();
    return nullptr;
  } catch (const std::exception& error) {
    state.reset();
    response = error.what();
    return response.c_str();
  }
}
}

Clock::time_point Clock::now() noexcept { return clock_time; }

void browser_match(int line, bool suppressed) {
  push(suppressed ? "suppress" : "match", {}, line);
}

void browser_forward(Key key) {
  if (is_device_key(key)) push("forward", key_name(key));
}

extern "C" {
EMSCRIPTEN_KEEPALIVE const char* load_config(const char* config, const char* layout,
    const char* window_class, const char* title, const char* path, const char* device, const char* device_id) {
  state.reset();
  trace.clear();
  clock_time = {};
  phase = "Setup";
  return result([&] {
    if (!set_browser_layout(layout)) throw std::runtime_error("Choose a supported keyboard layout.");
    auto stream = std::istringstream(config);
    auto parsed = ParseConfig()(stream);
    auto port = std::make_unique<BrowserPort>(parsed.actions);
    auto& control = *port;
    auto next = std::make_unique<BrowserState>(std::move(port), control);
    next->load(std::move(parsed), window_class, title, path, device, device_id);
    state = std::move(next);
  });
}

EMSCRIPTEN_KEEPALIVE const char* feed_key(const char* name, int down, int amount, int elapsed) {
  return result([&] {
    if (!state) throw std::runtime_error("Load a configuration before simulating input.");
    const auto key = get_key_by_name(name);
    if (!is_device_key(key))
      throw std::runtime_error(std::string("Expected a physical key in the trial: ") + name);
    state->feed(key, down, amount, elapsed);
  });
}

EMSCRIPTEN_KEEPALIVE const char* finish_trial() {
  try {
    state->finish();
    auto json = std::ostringstream();
    json << "{\"events\":[";
    const char* comma = "";
    for (const auto& event : trace) {
      json << comma << "{\"time\":" << event.elapsed << ",\"type\":" << quote(event.type)
           << ",\"phase\":" << quote(event.phase) << ",\"detail\":" << quote(event.detail)
           << ",\"value\":" << event.value << "}";
      comma = ",";
    }
    json << "]}";
    response = json.str();
  } catch (const std::exception& error) {
    response = "{\"error\":" + quote(error.what()) + "}";
  }
  state.reset();
  trace.clear();
  return response.c_str();
}
}
