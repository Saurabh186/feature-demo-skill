# feature-demo (Claude skill)

Tell Claude which feature to demo and where it lives. Claude walks through it in a real browser and produces a narrated MP4 (cursor, highlight, auto-zoom, captions, voice-over) plus written steps for the sales team.

## Install (Claude Code)
```
/plugin marketplace add Saurabh186/feature-demo-skill
/plugin install feature-demo@feature-demo-marketplace
```
Then just ask: *"Make a demo video of the <feature> feature at <url>."*

Requires Node 18+. Voice-over uses macOS `say` (silent video on other systems).
