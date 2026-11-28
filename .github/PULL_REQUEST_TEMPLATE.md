## Summary

Describe what changed and why.

## Related Issue / Context

- Issue or task link:

## Safety & Architecture Checks

- [ ] No API keys or secrets exposed in client code (`VITE_*`)
- [ ] All untrusted inputs remain delimited (`<untrusted_content>`) and stripped via `stripControlChars`
- [ ] No mocked AI responses added
- [ ] `npm run typecheck`, `npx eslint .`, and `npm run build` pass locally
- [ ] If `firestore.rules` changed, `firebase-blueprint.json` and `docs/security-spec.md` are kept in sync
