# Changelog

## 0.1.4 — 2026-12-25

### Fixed
- Renaming a variable did not work when another variable starts with the same name, and could overwrite the start of an `[if]` tag
- Renaming a variable now also changes `&f.name`, `[elsif]`, `name="f.name"` and `[iscript]`, and leaves names such as `self.name` alone
- Labels and macros with Japanese names could not be renamed
- Renaming a character now also changes the `#name` lines
- Renaming a file could point the scenarios at another existing file. It is now refused
- Renaming a file no longer changes a file of the same name in another folder, and keeps the extension
- A new name that is not allowed or already used is refused

## 0.1.0 — 2025-03-12

Initial release.

### Free Features
- Syntax highlighting with embedded JS/HTML support
- Tag autocompletion with documentation for all built-in tags
- Hover documentation (bilingual: Japanese / English)
- Real-time diagnostics (undefined labels/macros, missing resources, unreachable code)
- Go-to-definition for labels and macros
- Find all references
- Document symbols / Outline / Breadcrumb
- Workspace symbols (Ctrl+T)
- Document links (clickable file references)
- Color decorators for hex colors
- Code folding (if/endif, macro/endmacro, etc.)
- Signature help (parameter hints)
- Code Lens (reference counts)
- Code Actions / Quick Fixes
- Inlay Hints
- Semantic Tokens
- Snippets for common patterns
- Rename (labels and macros)
- Call Hierarchy
- Bracket/pair highlight
- Variable Tracker tree view
- Scene Preview
- Dashboard sidebar

### Pro Features
- Breakpoint debugger with step execution and variable inspection
- Scenario flow graph visualization
- Auto-test runner (all routes)
- Performance profiler
- Refactoring tools (variable, character, and storage rename)
