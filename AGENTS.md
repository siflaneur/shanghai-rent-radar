# Repository Instructions (`shanghai-rent-radar`)

All AI coding agents working in this repository MUST follow these project rules:

1. **Read `HANDOFF.md` first**: Before modifying code or config, read [HANDOFF.md](./HANDOFF.md) to understand the current architecture, business invariants, and recent handoff state.
2. **Mandatory AI Model Attribution on Every Commit**:
   - Every `git commit` in this repository MUST explicitly attribute the actual AI model executing the work, using `<noreply@ai-model.invalid>` (NEVER use `<model>@users.noreply.github.com`, which GitHub resolves to unrelated real users with matching usernames):
     ```bash
     git -c user.name="<Model Name>" -c user.email="noreply@ai-model.invalid" commit \
       -m "<type>(<scope>): <summary> [by <Model Name>]" \
       -m "Signed-off-by: <Model Name> <noreply@ai-model.invalid>"
     ```
   - Replace `<Model Name>` with the real active model name (for example `Claude Opus 4.6`, `Gemini 2.5 Pro`, `GPT-5.4`). Never omit the model name or forge another model's identity.
3. **Secrets & Environment Safety**:
   - Never read out loud, log, hardcode, or commit `.env.local`, `.env.*.local`, or any `VITE_AMAP_KEY` / security code.
   - Keep `node_modules`, `dist`, and `release` untracked (covered by `.gitignore`).
   - On Windows PowerShell, always invoke `npm.cmd` and `npx.cmd` rather than `npm` / `npx`.
4. **Verification & Handoff Update**:
   - After any code change, run `npm.cmd run test`, `npx.cmd tsc --noEmit`, and `npm.cmd run build` before reporting completion.
   - Before ending a session or handing over to another model/session, append an accurate row to the **交接记录（Handoff Log）** table in `HANDOFF.md`.
