# Shotcraft Atomic Library

`current.json` points to the active immutable standalone SDK snapshot. Use the stable launchers:

```bash
node verify.mjs
node cli.mjs stats
node cli.mjs list --capability OPACITY_REVEAL --layer EVIDENCE --phase REVEAL
```

Every snapshot is preserved under `snapshots/`. Runtime consumers resolve `current.json`; they do not depend on the 4.3 project tree.

