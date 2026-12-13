import Anthropic from "@anthropic-ai/sdk";
import { env } from "../env.js";

// Created lazily so the API boots (and /health passes) before ANTHROPIC_API_KEY is configured.
let client: Anthropic | undefined;
export const anthropic = () => (client ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }));
export const aiEnabled = () => !!env.ANTHROPIC_API_KEY;
