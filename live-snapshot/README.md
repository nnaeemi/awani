# Live site snapshot, 15 December 2025

awani.earth (Firebase Hosting) was deployed on 15 December 2025 from code that was never committed. This branch is `master` with the two source files that differ, recovered from the live site's published sourcemaps on 4 December 2026:

- `src/components/ContentComponents/StorybookHero.tsx`: the live intro. Pages slide sideways, with round arrow buttons on the left and right and a down arrow for the footer. There are no curled page corners, no keyboard hint and no page counter.
- `src/components/Layout/Footer.tsx`: the live footer, without the swipe-to-open gesture.

Every other source file the live site uses is identical to `master`.

The live SCSS is not in the sourcemaps. `compiled-index.css` is the live site's built stylesheet. Its `.storybook-*` rules are the only ones that differ from a build of `master`.
