"use server";

import { requirePerm, clientIp } from "@/lib/auth";
import { audit } from "@/lib/db";
import { answerQuestion, type AiAnswer } from "@/lib/ai";

export type AiState = { question?: string; answer?: AiAnswer; error?: string } | undefined;

export async function askAiAction(_prev: AiState, form: FormData): Promise<AiState> {
  const user = await requirePerm("ai", "view");
  const question = String(form.get("question") || "").trim().slice(0, 500);
  if (!question) return { error: "Type a question first." };
  const ip = await clientIp();
  try {
    const answer = await answerQuestion(user, question);
    audit(user, "ai_query", "ai", user.id, `AI assistant question: ${question.slice(0, 120)}`, ip);
    return { question, answer };
  } catch (e) {
    console.error(e);
    return { question, error: "The assistant could not answer that question right now. Try again." };
  }
}
