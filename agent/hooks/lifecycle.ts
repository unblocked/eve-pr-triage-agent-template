import { defineHook } from "eve/hooks";
import { logLifecycle, logLifecycleError } from "#lib/lifecycle-log.js";

export default defineHook({
  events: {
    "session.started"(_event, ctx) {
      logLifecycle("session.started", {
        channel: ctx.channel.kind,
        sessionId: ctx.session.id,
      });
    },
    "turn.started"(event, ctx) {
      logLifecycle("turn.started", { sessionId: ctx.session.id, ...event.data });
    },
    "step.started"(event, ctx) {
      logLifecycle("step.started", { sessionId: ctx.session.id, ...event.data });
    },
    "step.completed"(event, ctx) {
      logLifecycle("step.completed", {
        finishReason: event.data.finishReason,
        sequence: event.data.sequence,
        sessionId: ctx.session.id,
        stepIndex: event.data.stepIndex,
        turnId: event.data.turnId,
        usage: event.data.usage,
      });
    },
    "step.failed"(event, ctx) {
      logLifecycleError("step.failed", event.data.message, {
        code: event.data.code,
        sequence: event.data.sequence,
        sessionId: ctx.session.id,
        stepIndex: event.data.stepIndex,
        turnId: event.data.turnId,
      });
    },
    "message.completed"(event, ctx) {
      logLifecycle("message.completed", {
        finishReason: event.data.finishReason,
        messageLength: event.data.message?.length ?? 0,
        sessionId: ctx.session.id,
        stepIndex: event.data.stepIndex,
        turnId: event.data.turnId,
      });
    },
    "turn.completed"(event, ctx) {
      logLifecycle("turn.completed", { sessionId: ctx.session.id, ...event.data });
    },
    "turn.failed"(event, ctx) {
      logLifecycleError("turn.failed", event.data.message, {
        code: event.data.code,
        sequence: event.data.sequence,
        sessionId: ctx.session.id,
        turnId: event.data.turnId,
      });
    },
    "session.waiting"(_event, ctx) {
      logLifecycle("session.waiting", { sessionId: ctx.session.id });
    },
    "session.completed"(_event, ctx) {
      logLifecycle("session.completed", { sessionId: ctx.session.id });
    },
    "session.failed"(event, ctx) {
      logLifecycleError("session.failed", event.data.message, {
        code: event.data.code,
        sessionId: ctx.session.id,
      });
    },
  },
});
