export function generationDestination(provider?: string | null): string {
  switch (provider) {
    case "gemini_subscription": return "Google (Gemini)";
    case "claude_subscription": return "Anthropic (Claude)";
    case "codex_chatgpt_plan": return "OpenAI (Codex with ChatGPT)";
    case "chatgpt_plan": return "OpenAI (ChatGPT)";
    default: return "the configured provider";
  }
}
