# ShipWitness Verification Action

Install a pinned public ShipWitness CLI release and verify an existing checkout. The action publishes a job summary and an artifact with sanitized check metadata and a SHA-256 checksum.

```yaml
permissions:
  contents: read
steps:
  - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
    with:
      persist-credentials: false
  - uses: saifmodan2006/shipwitness-action@v0.1.0
    with:
      version: "0.1.0"
      checks: secrets
      mandatory: secrets
```

Use a pinned Action commit in production. The command and network effects are opt-in. Verify untrusted pull requests with `pull_request` and read-only workflow permissions. Use reviewed checkouts and isolation before approving scripts.

Alternate configuration requires ShipWitness 0.1.1 or later. The relative configuration path is resolved inside the project. Docker mode requires a provisioned Linux engine and the pinned image from the [ShipWitness Docker guide](https://saifmodan2006.github.io/ShipWitness/security.html#docker-isolation). Networked dependency installation requires its own input.

[ShipWitness documentation](https://saifmodan2006.github.io/ShipWitness/) · [Source](https://github.com/saifmodan2006/ShipWitness)
