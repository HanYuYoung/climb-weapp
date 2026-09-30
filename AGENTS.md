# Repository Guidelines

## Project Structure & Module Organization

This repository is a WeChat Mini Program for recording treadmill climbing distance, weight progress, goals, and badges. The app entry points are `app.js`, `app.json`, and `app.wxss`. It is a single-page app: the only page is `pages/index/`, which renders four tab views (home, stats, badges, mine) from one `.js` / `.wxml` / `.wxss` / `.json` set. There are no custom components or shared helper modules — keep page logic in `pages/index/index.js` and page styles in `pages/index/index.wxss`. Images and icons live in `assets/`, dark-mode tokens in `theme.json`, Node-based page tests in `tests/`, and `project.config.json` / `project.private.config.json` are WeChat DevTools project settings.

## Build, Test, and Development Commands

There is no npm package or CLI build script in this project. Open the repository root in WeChat DevTools and use:

- **Compile**: rebuilds and runs the Mini Program in the simulator.
- **Preview**: creates a QR code for testing on a device.
- **Upload**: publishes a build candidate to the WeChat Mini Program backend.

Run the page tests with `node tests/index-page.test.js`. Use DevTools' built-in console and storage inspector when changing `wx` APIs or local persistence.

## Coding Style & Naming Conventions

Use 2-space indentation, matching `project.config.json`. JavaScript follows the existing style: single quotes, no semicolons, `const`/`let`, camelCase functions and data fields, and uppercase constants for storage keys such as `RECORDS_KEY`. Keep page state inside `data` and update it through `this.setData()`. Name folders in lowercase kebab-case, and keep the four Mini Program files together for each page module.

## Testing Guidelines

`tests/index-page.test.js` is a dependency-free Node test runner that mocks the `wx` API; it covers saving records, saving goals, weight updates, editing/deleting records, badge unlocks, calendar and weight-chart data, plus key markup and style expectations. Add or update a test whenever page behaviour, form fields, or markup change. Before submitting changes, also verify affected flows manually in WeChat DevTools and, for UI changes, on a real device preview when possible: saving a record (distance, incline, duration, weight), saving goals, tab switching, weekly chart labels, badge progress, and local storage persistence.

## Commit & Pull Request Guidelines

History is linear on `main` with short imperative commit messages such as `Update badge progress layout` or `Fix goal validation`. Keep one logical change per commit so any single change can be reverted on its own. Pull requests should include a concise description, screenshots or screen recordings for UI changes, test results (`node tests/index-page.test.js`), and any configuration changes. Link related issues when available.

## Security & Configuration Tips

Do not commit private credentials or user-specific settings beyond the existing project files. Treat `wx.getStorageSync` data as local-only and avoid adding sensitive personal data to stored records. Keep asset paths root-relative when referenced from Mini Program pages, for example `/assets/icon-medal.png`. Files that are not needed at runtime (docs, screenshots, tests, design mockups, SVG sources) are excluded from the build through `packOptions.ignore` in `project.config.json` — add new ones there instead of leaving them in the package.
