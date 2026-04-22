# Tailscale Tunnel Mode — PR Proposal for hasugoii

This file tracks the outreach to contribute Tailscale support upstream.

---

## Status
Sent via Open VSX contact / any available channel. Awaiting response.

---

## Message to send to hasugoii

**Subject:** Tailscale tunnel support — would you accept a PR?

Hi hasugoii,

Big fan of Antigravity Remote Control. I added Tailscale tunnel mode to a local fork
and it works well — wanted to offer it upstream before publishing separately.

**What the change adds:**

A third tunnel mode (`tailscale`) alongside `quick` and `named`. When selected, the
extension runs `tailscale serve <port>` instead of cloudflared, capturing the
`*.ts.net` URL from stdout. On stop, it runs `tailscale serve --https=443 off` to
clean up. No Cloudflare account needed — works purely within the user's Tailnet.

**The diff is small (~40 lines across two files):**

In `tunnel.ts`, add after `startQuick()`:

```typescript
async startTailscale(localPort: number): Promise<string> {
  this.status = 'starting';
  this.stop();
  this.killStaleProcesses();

  try {
    execSync('tailscale serve --https=443 off', { stdio: 'ignore', timeout: 5000 });
  } catch {}

  return new Promise((resolve, reject) => {
    this.process = spawn('tailscale', ['serve', localPort.toString()], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let urlFound = false;
    const timeout = setTimeout(() => {
      if (!urlFound) {
        this.status = 'error';
        reject(new Error('Tailscale URL not found within 15s'));
      }
    }, 15_000);

    const handleOutput = (data: Buffer) => {
      const output = data.toString();
      const match = output.match(/https:\/\/[^\s]+/);
      if (match && !urlFound) {
        urlFound = true;
        clearTimeout(timeout);
        this.url = match[0];
        this.status = 'running';
        this.log(`Tailscale Tunnel ready: ${this.url}`);
        if (this.onUrlReady) this.onUrlReady(this.url);
        resolve(this.url);
      }
    };

    this.process.stdout?.on('data', handleOutput);
    this.process.stderr?.on('data', handleOutput);
    this.process.on('error', (err) => {
      clearTimeout(timeout);
      this.status = 'error';
      reject(err);
    });
    this.process.on('exit', (code) => {
      if (this.status === 'running') {
        this.status = 'stopped';
        this.log(`Tailscale exited (code ${code})`);
      }
      try {
        execSync('tailscale serve --https=443 off', { stdio: 'ignore' });
      } catch {}
    });
  });
}
```

In `package.json`, add `"tailscale"` to the `tunnelMode` enum and update the description.

In `extension.ts` `startRemote()`, add before the `named` branch:
```typescript
if (tunnelMode === 'tailscale') {
  await tunnel.startTailscale(actualPort);
} else if ...
```

In the settings panel HTML, add the radio button alongside Quick and Named.

**My working fork** (compiled, no source available to me):
https://github.com/Po1o85718/antigravity-remote-control-tailscale

Happy to submit a proper PR if you share the source repo, or you can apply the
patch directly. Either way — keep up the great work on the extension.

— Marco (github.com/Po1o85718)

---

## Where to send it

hasugoii has no public GitHub profile found. Try these channels in order:
1. Open VSX extension page — "Report Abuse" link sometimes has contact info
2. Any linked social/contact on the Open VSX namespace page:
   https://open-vsx.org/user/hasugoii
3. If the extension references a Discord/community (Antigravity IDE may have one)
