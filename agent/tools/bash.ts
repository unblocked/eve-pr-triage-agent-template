// v1 has no sandbox: the agent triages from the PR diff that the GitHub channel
// injects into context, and acts only through `apply_labels`. The sandbox-bound
// default tools are disabled so the model's surface reflects what it can do.
import { disableTool } from "eve/tools";

export default disableTool();
