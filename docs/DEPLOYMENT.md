# Deployment

Run npm run check, npm run test:unit, and npm run build. Serve release/ over HTTP; file:// is unsupported. GitHub Pages uses Actions and publishes the generated release/ on the default branch. The separate validation workflow runs the packaged browser smoke. Verify Actions and the live manifest revision.
