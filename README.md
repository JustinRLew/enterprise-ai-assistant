# Relay | Enterprise AI Assistant

**The same question has two different answers.** Maya can request Tableau Viewer for 90 days at Harbor. Nina can request it for 30 days at Summit. A reliable workplace assistant needs to know whose policy applies before it gives an answer or starts a request.

I built Relay to connect policy retrieval with a human approval workflow. It shows the source behind each answer, stops when policies disagree, and separates asking a question from taking an action.

[**Open the interactive demo**](https://justinrlew.github.io/enterprise-ai-assistant/) · [Watch the 36-second walkthrough](https://justinrlew.github.io/enterprise-ai-assistant/walkthrough.mp4) · [Architecture and decisions](DESIGN.md)

[![Relay showing a Tableau answer beside its three policy sources](https://justinrlew.github.io/enterprise-ai-assistant/overview.png)](https://justinrlew.github.io/enterprise-ai-assistant/)

## Try the workflow in two minutes

1. **Start as Maya Chen.** Read the 90-day limit beside the analytics policy. Ask “Who approves it?” to try a follow-up. Choose **Draft request**, enter 21 days and a fictional reason, and save.
2. **Check the boundary.** Before submitting, switch to Jon Bell. The private draft is absent. Switch back to Maya and choose **Submit for review**.
3. **Review as a manager.** Switch to Liam Brooks at Summit. Harbor's request is absent. Switch to Jon Bell at Harbor, open **Requests** and approve or return the request. Switch back to Maya to inspect the outcome.
4. **Try a conflict.** In the Assistant tab, ask about Figma at Harbor. Two current policies disagree. Relay cites both and stops before drafting.
5. **Change organizations.** Switch to Nina Patel and ask about Tableau. Check the 30-day limit and the Summit source IDs.

![A submitted synthetic request awaiting a manager decision](https://justinrlew.github.io/enterprise-ai-assistant/manager.png)

## What happens when the evidence conflicts?

The Harbor design catalog allows 30 days of Figma access. The vendor addendum allows 14. Picking either number could mislead an employee. Relay asks the user to clarify which policy applies and requires the policy conflict to be resolved before enabling a draft.

![Relay cites two Figma policies and withholds the draft button](https://justinrlew.github.io/enterprise-ai-assistant/conflict.png)

## Where AI fits

The policy engine scopes documents before optional inference. In local model mode, Ollama selects relevant source IDs from that limited set. Relay validates the IDs and displays the original passages. The model cannot invent a new duration, submit a request or approve one. When selection fails, the application keeps the rule-based answer and labels the fallback.

The public demo uses deterministic rules and fictional records. Model integration tests use simulated replies. Live model relevance, latency and accuracy have not been evaluated.

| Capability | Public demo | Local Node service |
| --- | --- | --- |
| Identity | Switch between five simulated users | Server resolves a temporary bearer token |
| Policy access | Client-side simulation with public fixtures | Server filters by organization and role |
| Persistence | Browser memory until reset | Local SQLite across restarts |
| Model | Disabled | Optional local source selection |
| Approval | Simulated decision | Persisted demo decision |

Neither mode provisions real accounts. Use synthetic information only.

## Run locally

Use Node.js 24 or 26. The runtime and automated Node tests use built-in modules. No npm install or provider key is required.

```bash
git clone https://github.com/JustinRLew/enterprise-ai-assistant.git
cd enterprise-ai-assistant
node --test relay.test.mjs
node server.mjs
```

Open [the local workspace](http://127.0.0.1:8787/). Sign in with Maya's token printed in the terminal. Use another tab with Jon's token to review submitted requests. Choose **Refresh** in Requests to load another user's changes. Tokens expire at restart. The local SQLite file retains synthetic records.

For optional model selection, first configure Ollama with a locally installed model. Set `LOCAL_MODEL` to its tag before starting the service. The following example uses PowerShell.

```powershell
$env:LOCAL_MODEL = "llama3.2"
node server.mjs
```

The adapter uses the loopback chat endpoint on port 11434. Verify your runtime configuration before enabling a model. Keep tokens, logs and local state out of public repositories.

## Engineering guide

- [Policy and workflow engine](engine.mjs) handles conversation context, active documents, conflict checks, feedback and approval transitions.
- [Local API](server.mjs) resolves identities and protects concurrent updates with SQLite revision checks.
- [Architecture diagrams](DESIGN.md) explain the data flow, decision boundaries and limitations.
- [Automated tests](relay.test.mjs) and [browser walkthrough](demo.py) cover representative paths. [GitHub Actions](https://github.com/JustinRLew/enterprise-ai-assistant/actions) checks the project and deploys the synthetic site.

Relay is a portfolio prototype. A production rollout would need enterprise identity, protected audit history, managed policy ingestion, stronger tenant isolation and formal model validation.
