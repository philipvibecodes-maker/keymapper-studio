// SPDX-License-Identifier: GPL-3.0-only
#include "client/unix/StringTyperImpl.h"

namespace {
struct LayoutEntry {
  char32_t point;
  unsigned scan_code;
  int modifiers;
};
struct OutputEntry {
  unsigned scan_code;
  char32_t points[8];
};
#include "layouts.inc"

template<size_t Size>
char32_t output_character(const OutputEntry (&entries)[Size], Key key, unsigned modifiers) {
  for (const auto& entry : entries)
    if (entry.scan_code == *key) return entry.points[modifiers];
  return 0;
}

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

char32_t browser_output_character(Key key, bool shift, bool right_alt, bool caps) {
  if (key == Key::Enter || key == Key::NumpadEnter) return U'\n';
  if (key == Key::Tab) return U'\t';
  if (right_alt && selected == "us") return 0;
  const auto modifiers = (shift ? 1u : 0u) | (right_alt ? 2u : 0u) | (caps ? 4u : 0u);
  if (selected == "de") return output_character(de_output, key, modifiers);
  if (selected == "uk") return output_character(uk_output, key, modifiers);
  return output_character(us_output, key, modifiers);
}
