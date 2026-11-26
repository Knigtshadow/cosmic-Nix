// Clean-room parser for industry-standard Adobe/IRIDAS .cube 1D/3D LUT files.
#pragma once

#include <cctype>
#include <cstdlib>
#include <sstream>
#include <string>
#include <vector>

namespace cosmic {

struct ParsedCubeLut {
  bool valid = false;
  int size = 0;
  float domainMin[3] = {0.0f, 0.0f, 0.0f};
  float domainMax[3] = {1.0f, 1.0f, 1.0f};
  std::vector<float> data;  // 3 * size^3 RGB floats
  std::string title;
  std::string error;
};

inline ParsedCubeLut ParseCubeLutText(const std::string& text) {
  ParsedCubeLut out;
  std::istringstream iss(text);
  std::string line;

  while (std::getline(iss, line)) {
    // Trim leading/trailing whitespace
    size_t start = 0;
    while (start < line.size() && std::isspace(static_cast<unsigned char>(line[start]))) {
      ++start;
    }
    if (start >= line.size() || line[start] == '#') continue;

    std::string trimmed = line.substr(start);
    while (!trimmed.empty() && std::isspace(static_cast<unsigned char>(trimmed.back()))) {
      trimmed.pop_back();
    }
    if (trimmed.empty()) continue;

    if (trimmed.rfind("TITLE", 0) == 0) {
      size_t q1 = trimmed.find('"');
      size_t q2 = trimmed.rfind('"');
      if (q1 != std::string::npos && q2 != std::string::npos && q2 > q1) {
        out.title = trimmed.substr(q1 + 1, q2 - q1 - 1);
      }
      continue;
    }

    if (trimmed.rfind("LUT_3D_SIZE", 0) == 0) {
      std::istringstream ls(trimmed.substr(11));
      int n = 0;
      if (!(ls >> n) || n < 2 || n > 129) {
        out.error = "Invalid LUT_3D_SIZE (expected 2..129)";
        return out;
      }
      out.size = n;
      out.data.reserve(static_cast<size_t>(n) * n * n * 3u);
      continue;
    }

    if (trimmed.rfind("DOMAIN_MIN", 0) == 0) {
      std::istringstream ls(trimmed.substr(10));
      ls >> out.domainMin[0] >> out.domainMin[1] >> out.domainMin[2];
      continue;
    }

    if (trimmed.rfind("DOMAIN_MAX", 0) == 0) {
      std::istringstream ls(trimmed.substr(10));
      ls >> out.domainMax[0] >> out.domainMax[1] >> out.domainMax[2];
      continue;
    }

    // Ignore optional 1D LUT headers gracefully or parse numeric triples
    if (std::isalpha(static_cast<unsigned char>(trimmed[0]))) {
      continue;
    }

    std::istringstream ls(trimmed);
    float r = 0.0f, g = 0.0f, b = 0.0f;
    if (ls >> r >> g >> b) {
      out.data.push_back(r);
      out.data.push_back(g);
      out.data.push_back(b);
    }
  }

  if (out.size < 2) {
    out.error = "Missing LUT_3D_SIZE directive";
    return out;
  }

  const size_t expected = static_cast<size_t>(out.size) * out.size * out.size * 3u;
  if (out.data.size() != expected) {
    out.error = "LUT triplet count mismatch: expected " + std::to_string(expected / 3u) +
                ", got " + std::to_string(out.data.size() / 3u);
    return out;
  }

  out.valid = true;
  return out;
}

}  // namespace cosmic
