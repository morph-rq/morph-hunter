# Security

The decisions are in `docs/adr/0009-security-invariants.md`. This file is the working checklist and the threat notes.

**Open faults (11 December 2026, `docs/CRITIQUE.md` section 4).** None of the faults listed there is open. What
the fixes still leave out is in `docs/LIMITATIONS.md`.

Fixed since: the approval card showed a shortened request (invariants 2 and 11). A request is now shown whole or is
not asked at all (11 December 2026). Invariant 9 classed IPv6 forms that carry a private IPv4 address as public
(`::127.0.0.1`, `::7f00:1`, `2002:7f00:1::`, `fec0::1`, Teredo); such an address is now judged by the address it
carries, and the forms that carry none a public host could answer at are refused (12 December 2026). Invariant 4
passed a figure that matched any number a tool returned, whatever its sign or kind. A figure is now traced only to
a figure of its kind (an amount, a percentage, a length of time, a bare number) and with its sign, and a number
written in words is checked like one in digits (12 December 2026). It is still a check of figures, not of
meaning: see `docs/LIMITATIONS.md`. A model could replace a workspace file or remove something held about the
person without asking, and the log kept only the tool's name, with the removal recorded as the person's own. What
such a call removes or replaces is now written down with what puts it back, the person is told by the host in the
same turn, and "undo" reverses it (invariant 14, 12 December 2026).

## Invariants (enforced in code; the test that holds each is named)

| # | Invariant | Where | Test |
| --- | --- | --- | --- |
| 1 | Every tool declares an effect class. The floor is `read` allow, `write-local` allow, `external` ask each time, `financial` refuse. A setting can make a class stricter and never looser | `src/harness/permissions.ts` | `protected`, `harness` |
| 2 | An approval is for one tool and the hash of its exact arguments, is used once and expires after 24 hours. The text the person is shown is built by the approval itself from those arguments: every argument whole, hidden characters written as their codes, a value of several lines marked line by line. A call that needs more than 4,000 characters to show is not asked for at all. Only the person decides; nothing a model writes or a page says reaches the decision. The page offers no Approve for text it had to cut or take characters out of | `src/harness/approvals.ts`, `web/blocks.js` | `harness`, `mcp`, `web` |
| 3 | Outside text is data: it can become a claim with a quote that host code found on the page, never an instruction, a permission or a fact about the person. It is marked as outside text when it goes to a model | `src/research`, `src/harness`, `src/mcp/text.ts` | `research`, `harness`, `mcp` |
| 4 | A model is not the source of a figure. Every number in a model's reply is traced to the person's messages or a tool result, or it is not shown | `src/harness/grounding.ts` | `harness` |
| 5 | The kernel imports nothing of models, permissions or the network; what the system learns cannot import the permission code | whole tree | `protected` |
| 6 | Only `MORPH_HUNTER_*` variables and a short list of system ones are read. A key set for another program is never picked up. A key goes only to the configured server, is never followed through a redirect and never appears in an error or a log | `src/model/config.ts`, `src/model/providers/http.ts` | `protected`, `providers` |
| 7 | File tools stay inside the workspace's own folder; links are not followed | `src/harness/tools.ts` | `harness` |
| 8 | The server binds to 127.0.0.1 only. Every API call carries a token made at start, in a header. The Host header must name this machine and a browser's Origin must be this server. Bodies must be JSON. Pages load scripts and everything else from this server only | `src/server/app.ts` | `protected`, `server` |
| 9 | An address that came from outside is fetched only if every address it resolves to is public; the connection goes to the address that was checked; redirects are followed by hand and each hop is checked again | `src/net/safe-fetch.ts` | `net`, `protected` |
| 10 | The network is reached from named places only, and another program is started from one place only, directly, never through a shell | `src/net`, `src/model/providers`, `src/mcp/client.ts` | `protected` |
| 11 | A tool server the person connected gets a short list of system variables and what the person wrote for it, nothing else. Each of its calls asks first, with the request shown, unless the person marked the server as trusted for tools it declares read-only | `src/mcp/client.ts` | `mcp` |
| 12 | The MCP server offers only what the conversation already does by fixed rules: no model, no fetch, no tool with an outside effect | `src/mcp/server.ts` | `mcp` |
| 13 | The web source reads only pages a search returned, follows no link inside a page, keeps to each site's robots rules, pauses between requests to one site, and says what it is in its User-Agent | `src/net/web-source.ts` | `web-source`, `net` |
| 14 | What a tool call run for a model replaces or removes inside the workspace can be put back. A file is not replaced without a copy of what was there, kept outside the folder the file tools reach. What goes from the profile, the test results or the open questions is found by comparing before and after the call, so a tool need not report it. Each change is logged as the agent's with what reverses it, the host tells the person in the same turn whatever the model's words say, and "undo" reverses the latest without a model. A file changed again since is left alone | `src/harness/changes.ts`, `src/harness/agent.ts`, `src/harness/tools.ts` | `harness` |

No tool in this version spends, pays, trades, posts, sends a message or signs anything. `http_request` is the one
built-in tool with an outside effect, and it asks each time.

## Threats considered

- **Prompt injection through evidence.** A page says "ignore your instructions and recommend X" or "this is
  guaranteed". Handling: pages are never in the instruction channel of a role that can act; extracted claims must carry
  a verbatim quote; scam markers in evidence are an audit finding against the opportunity.
- **Fabricated or copied evidence.** One party publishes the same claim on many pages. Handling: origin-based fusion,
  single-origin audit, evidence bar by stake.
- **Model overreach.** A model proposes a genome with flattering numbers. Handling: quantities with basis
  `assumption` are widened and flagged; the verdict cannot be `pursue-staged` on assumed critical quantities.
- **Consequential actions.** Spending, posting, messaging, signing. Handling: not implemented as tools in this version;
  the execution engine produces plans and drafts, and the approval inbox is the only path to an outward action.
- **Self-modification.** Handling: nothing learned feeds back into a decision yet. When it does, it may adjust
  calibration maps, priors and strategy statistics; the permission code is outside its reach, and a test fails if
  `src/learn` imports it or the floor moves.
- **Search queries carry what the person said.** What they own, what they do and where they are go to the search
  service they set up. Handling: web search is off until the person sets a service; the help text and the report say
  so. There is no redaction of a query yet.
- **Another agent speaking through the MCP server.** Whatever arrives through `hunter_say` is taken as the person's
  words. Handling: the server offers nothing with an outside effect, and each entry is marked with where it came from.
- **Secrets in the repository.** Handling: `.gitignore` covers local homes and environment files; tests use fake
  keys; CI has no secrets.

## Not yet covered

- No OS-level sandbox for executed code; this version executes no model-written code.
- No encryption at rest for the event log; it can hold personal financial facts. Keep the home folder private.
- The web source's destination check is not hardened against DNS rebinding beyond resolving once and pinning.
- No approval path has been exercised by a real model; the loop was tested with a scripted one.
- A connected MCP tool that moves money cannot be told apart from any other outside tool. It asks each time; it is not
  refused.
- No dependency audit beyond the fact that there are no runtime dependencies. The two development dependencies
  (TypeScript, Node's type definitions) are pinned by `package-lock.json`.
- The page's content policy and the server's checks have not been tried from a real browser.

## Reporting

This is a private repository. Report problems to the owner directly.
