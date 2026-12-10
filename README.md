# SeekChat — Static BYOK AI Web Client

A lightweight, zero-build, privacy-first web client for OpenAI-compatible APIs (configured by default for `https://100milionseek.top/v1` and `deepseek-v4.1-flash-free`).

## Security & Privacy
- **No API keys are stored in this repository.**
- Your API key, endpoint, and chat history are stored strictly in your browser's `localStorage` and sent directly from your browser to the configured API Base URL.

## Deploying on GitHub Pages + `isroot.in`
1. Push `index.html`, `styles.css`, and `app.js` to a GitHub repository.
2. Enable **Settings → Pages** (Deploy from branch `main` / `/ (root)`).
3. In **isroot.in**, add a `CNAME` record for your custom subdomain pointing to `<your-github-username>.github.io`.
4. In your GitHub repo **Settings → Pages → Custom domain**, enter `<your-subdomain>.isroot.in` and save (this creates the `CNAME` file).
