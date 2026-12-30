# Codebase context

Valkey Search is a Valkey module written in C++. Top-level directories at the reviewed commit: `src` (module source), `vmsdk` (support library), `testing` (C++ unit tests), `integration` (Python integration tests), `docs` (command and topic documentation), and `rfc`. The change is reviewed on the commit named in the case. This workspace holds the whole checkout at that commit except `third_party` and files over 200 KB, so read any file there for context. Documentation is part of the change: check each claim in a doc against the code it describes.
