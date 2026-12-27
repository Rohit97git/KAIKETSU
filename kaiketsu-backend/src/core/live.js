import { Server } from "socket.io";
import { runWithContext, getContext } from "./context.js";
import authenticate from "../middleware/authenticate.middleware.js";
import env from "../config/env.js";

export function connectLive(server) {
  const io = new Server(server, {
    path: "/api/live",
    cors: { origin: env.corsOrigins, credentials: true },
    maxHttpBufferSize: 16384,
    serveClient: false,
  });
  io.use(async (socket, next) => {
    const req = { headers: { authorization: "Bearer " + socket.handshake.auth.token } };
    try {
      await runWithContext({}, () => authenticate(req, {}, () => {}));
      socket.data.room = req.auth.company.id + "/" + req.auth.user.id;
      next();
    } catch {
      next(new Error("Please sign in again."));
    }
  });
  io.on("connection", (socket) => {
    socket.join(socket.data.room);
    const timer = setTimeout(() => socket.disconnect(true), 14 * 60000);
    socket.once("disconnect", () => clearTimeout(timer));
  });
  return io;
}

// Send only an invalidation event. The subsequent HTTP read checks current permissions.
export function publishAfterWrite(req, res, next) {
  const ctx = getContext();
  ctx.recipients = new Set();
  res.once("finish", () => {
    if (res.statusCode >= 400) return;
    for (const id of ctx.recipients) req.app.locals.live?.to(ctx.companyId + "/" + id).emit("inbox");
  });
  next();
}
