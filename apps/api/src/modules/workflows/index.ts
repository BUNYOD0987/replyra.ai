import { Elysia, t } from "elysia";
import { authPlugin } from "../auth/plugin";
import { getWorkflow, saveWorkflow } from "../../services/workflows";
import { getAgent } from "../../services/agents";
import { requireUserWorkspace } from "../../services/workspace";

const workflowBodySchema = t.Object({
  agentId: t.String(),
  nodesJson: t.String({ maxLength: 500_000 }),
  edgesJson: t.String({ maxLength: 500_000 }),
  name: t.Optional(t.String()),
});

export const workflowsModule = new Elysia({ prefix: "/workflows", tags: ["workflows"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user, query, set }) => {
      const ws = await requireUserWorkspace(user.id);
      const agent = await getAgent(ws.id, query.agentId);
      if (!agent) {
        set.status = 404;
        return { error: "agent_not_found" };
      }
      const workflow = await getWorkflow(ws.id, query.agentId);
      return workflow ?? { nodesJson: "[]", edgesJson: "[]" };
    },
    {
      auth: true,
      query: t.Object({ agentId: t.String() }),
    },
  )
  .post(
    "/",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id);
      const agent = await getAgent(ws.id, body.agentId);
      if (!agent) {
        set.status = 404;
        return { error: "agent_not_found" };
      }
      return saveWorkflow(ws.id, body.agentId, {
        nodesJson: body.nodesJson,
        edgesJson: body.edgesJson,
        name: body.name,
      });
    },
    { auth: true, body: workflowBodySchema },
  );
