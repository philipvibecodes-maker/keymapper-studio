// SPDX-License-Identifier: GPL-3.0-only
#include "client/unix/StringTyperImpl.h"

namespace {
struct LayoutEntry {
  char32_t point;
  unsigned scan_code;
  int modifiers;
};
#include "layouts.inc"

std::string_view selected = "us";

class BrowserStringTyper : public StringTyperImpl {
public:
  template<size_t Size>
  explicit BrowserStringTyper(const LayoutEntry (&entries)[Size]) {
    for (const auto& entry : entries)
      m_dictionary[entry.point] = {{ static_cast<Key>(entry.scan_code), entry.modifiers }};
    m_dictionary[U'\r'] = {{ Key::Enter }};
    m_dictionary[U'\t'] = {{ Key::Tab }};
  }
};
}

bool set_browser_layout(std::string_view layout) {
  // Keep static strings. Emscripten's temporary C argument buffer expires.
  if (layout == "us") selected = "us";
  else if (layout == "uk") selected = "uk";
  else if (layout == "de") selected = "de";
  else return false;
  return true;
}

std::unique_ptr<StringTyperImpl> make_string_typer_generic() {
  if (selected == "de") return std::make_unique<BrowserStringTyper>(de);
  if (selected == "uk") return std::make_unique<BrowserStringTyper>(uk);
  return std::make_unique<BrowserStringTyper>(us);
}
