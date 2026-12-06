# CryptoLogin website

Source of <https://erabytse.github.io/cryptologin-website/>: the landing page and live demo of
[CryptoLogin](https://github.com/erabytse/CryptoLogin), passwordless authentication where the server
stores public keys only.

## What is here

| Path | Purpose |
| ---- | ------- |
| `index.html` | Landing page and live demo (V3 flow) |
| `js/demo-v3.js` | Demo logic. Uses [`cryptologin-client`](https://www.npmjs.com/package/cryptologin-client) 1.3.0 from jsDelivr and shows every request it sends |
| `css/style.css`, `css/v3.css` | Styles (palette in `style.css`, V3 components in `v3.css`) |
| `demo.html`, `demo_v2.html` | Redirects to the new demo (the V1/V2 demos are retired) |
| `js/main.js` | Navigation and scrolling |

## Run locally

```bash
python -m http.server 5500
# open http://localhost:5500
```

On `localhost`, the demo calls a local API at `http://localhost:8000/api/v1`
(`pip install cryptologin && cryptologin run --port 8000`). Elsewhere it calls `https://api.docudeeper.com/api/v1`.

The demo needs Ed25519 in Web Crypto: Chrome 137+, Firefox 129+, Safari 17+.

## License

MIT © [erabytse](https://github.com/erabytse)
