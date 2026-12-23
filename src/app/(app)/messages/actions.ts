"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser, clientIp } from "@/lib/auth";
import { isStaff } from "@/lib/comm";
import {
  createThread, replyToThread, respondToMessage, acknowledgeMessage, editMessage, deleteMessage, forwardMessage,
  setThreadFlag, closeThread, isParticipant,
} from "@/lib/messaging";

export type ComposeState = { error?: string } | undefined;

function filesFrom(form: FormData, field = "attachments"): File[] {
  return form.getAll(field).filter((f): f is File => typeof f === "object" && f !== null && "size" in f && (f as File).size > 0);
}

export async function composeMessageAction(_prev: ComposeState, form: FormData): Promise<ComposeState> {
  const user = await requireUser();
  if (!isStaff(user)) return { error: "Portal users cannot use internal staff messaging." };
  const recipientIds = form.getAll("recipient_ids").map(v => parseInt(String(v), 10)).filter(n => n > 0);
  const result = await createThread(user, {
    targetType: String(form.get("target_type") || "individual"),
    targetId: form.get("target_id") ? String(form.get("target_id")) : null,
    recipientIds,
    subject: String(form.get("subject") || ""),
    body: String(form.get("body") || ""),
    priority: String(form.get("priority") || "Normal"),
    requiresAction: form.get("requires_action") === "on",
    responseDeadline: form.get("response_deadline") ? String(form.get("response_deadline")) : null,
  }, filesFrom(form), { ip: await clientIp() });
  if (!result.ok || !result.conversationId) return { error: result.error || "Could not send the message." };
  revalidatePath("/messages");
  revalidatePath("/communications");
  redirect(`/messages/${result.conversationId}?sent=1`);
}

export async function replyAction(form: FormData) {
  const user = await requireUser();
  const convId = parseInt(String(form.get("conversation_id") || ""), 10);
  const res = await replyToThread(user, convId, { body: String(form.get("body") || ""), priority: String(form.get("priority") || "Normal") }, filesFrom(form), await clientIp());
  revalidatePath(`/messages/${convId}`);
  if (!res.ok) redirect(`/messages/${convId}?error=${encodeURIComponent(res.error || "Could not send the reply.")}`);
  redirect(`/messages/${convId}?replied=1`);
}

export async function respondAction(form: FormData) {
  const user = await requireUser();
  const recipientRow = parseInt(String(form.get("recipient_row") || ""), 10);
  const convId = parseInt(String(form.get("conversation_id") || ""), 10);
  const file = form.get("response_file");
  const res = await respondToMessage(user, recipientRow, String(form.get("response_text") || ""), file instanceof File && file.size > 0 ? file : null, await clientIp());
  revalidatePath(`/messages/${convId}`);
  if (!res.ok) redirect(`/messages/${convId}?error=${encodeURIComponent(res.error || "Could not submit the response.")}`);
  redirect(`/messages/${convId}?responded=1`);
}

export async function acknowledgeAction(form: FormData) {
  const user = await requireUser();
  const recipientRow = parseInt(String(form.get("recipient_row") || ""), 10);
  const convId = parseInt(String(form.get("conversation_id") || ""), 10);
  const res = acknowledgeMessage(user, recipientRow, await clientIp());
  revalidatePath(`/messages/${convId}`);
  if (!res.ok) redirect(`/messages/${convId}?error=${encodeURIComponent(res.error || "Could not acknowledge the message.")}`);
  redirect(`/messages/${convId}?acknowledged=1`);
}

export async function editMessageAction(form: FormData) {
  const user = await requireUser();
  const messageId = parseInt(String(form.get("message_id") || ""), 10);
  const convId = parseInt(String(form.get("conversation_id") || ""), 10);
  const res = editMessage(user, messageId, String(form.get("body") || ""), form.get("subject") ? String(form.get("subject")) : undefined);
  revalidatePath(`/messages/${convId}`);
  if (!res.ok) redirect(`/messages/${convId}?error=${encodeURIComponent(res.error || "Could not edit the message.")}`);
  redirect(`/messages/${convId}?edited=1`);
}

export async function deleteMessageAction(form: FormData) {
  const user = await requireUser();
  const messageId = parseInt(String(form.get("message_id") || ""), 10);
  const convId = parseInt(String(form.get("conversation_id") || ""), 10);
  const res = deleteMessage(user, messageId);
  revalidatePath(`/messages/${convId}`);
  if (!res.ok) redirect(`/messages/${convId}?error=${encodeURIComponent(res.error || "Could not delete the message.")}`);
  redirect(`/messages/${convId}?deleted=1`);
}

export async function forwardAction(form: FormData) {
  const user = await requireUser();
  const messageId = parseInt(String(form.get("message_id") || ""), 10);
  const convId = parseInt(String(form.get("conversation_id") || ""), 10);
  const recipientId = parseInt(String(form.get("recipient_id") || ""), 10);
  if (!recipientId) redirect(`/messages/${convId}?error=${encodeURIComponent("Select a colleague to forward the message to.")}`);
  const res = await forwardMessage(user, messageId, {
    targetType: "individual", recipientIds: [recipientId],
    subject: String(form.get("subject") || "Forwarded message"), body: String(form.get("note") || ""), priority: String(form.get("priority") || "Normal"),
  }, filesFrom(form), await clientIp());
  if (!res.ok || !res.conversationId) redirect(`/messages/${convId}?error=${encodeURIComponent(res.error || "Could not forward the message.")}`);
  redirect(`/messages/${res.conversationId}?forwarded=1`);
}

export async function flagThreadAction(form: FormData) {
  const user = await requireUser();
  const convId = parseInt(String(form.get("conversation_id") || ""), 10);
  const field = String(form.get("field") || "");
  const value = String(form.get("value") || "") === "1";
  if ((field === "archived" || field === "important") && convId && isParticipant(user.id, convId)) {
    setThreadFlag(user.id, convId, field, value);
  }
  revalidatePath("/messages");
  revalidatePath(`/messages/${convId}`);
  const back = String(form.get("back") || `/messages/${convId}`);
  redirect(back.startsWith("/messages") ? back : `/messages/${convId}`);
}

export async function closeThreadAction(form: FormData) {
  const user = await requireUser();
  const convId = parseInt(String(form.get("conversation_id") || ""), 10);
  const res = closeThread(user, convId);
  revalidatePath(`/messages/${convId}`);
  if (!res.ok) redirect(`/messages/${convId}?error=${encodeURIComponent(res.error || "Could not close the conversation.")}`);
  redirect(`/messages/${convId}?closed=1`);
}
