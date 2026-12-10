import { PluggyClient } from "pluggy-sdk";
import { env } from "../env.js";

let instance: PluggyClient | undefined;

export function pluggy(): PluggyClient {
  instance ??= new PluggyClient({
    clientId: env.pluggyClientId,
    clientSecret: env.pluggyClientSecret,
  });
  return instance;
}
