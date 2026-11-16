/**
 * prompt-builder.ts — canonical assembly of the agent system prompt.
 *
 * Both production (buffer.ts) and the in-UI playground (test-chat) MUST use this
 * so they never drift. Pure string assembly — no DB, no "use server".
 *
 * Order (guardrails go LAST — models obey end-of-prompt instructions most):
 *   now → summary → business info → knowledge base → response style →
 *   prompt base → WhatsApp format note → strict rules/restrictions
 */

export type ResponseStyle = "concise" | "balanced" | "detailed";

export interface PromptGuardrails {
  /** Things the agent must always do. */
  rules?: string[];
  /** Things the agent must never do / say / mention. */
  restrictions?: string[];
}

export interface SystemPromptVars {
  agentName?: string | null;
  businessName?: string | null;
  contactName?: string | null;
  /** Enlace público de reservas del negocio (holacitaya.app/<slug>), si está activo. */
  bookingLink?: string | null;
}

export interface BuildSystemPromptParts {
  nowContext: string;
  bizContext: string;
  promptBase: string;
  summary?: string | null;
  kbContext?: string | null;
  responseStyle?: ResponseStyle | null;
  guardrails?: PromptGuardrails | null;
  vars?: SystemPromptVars;
}

// "balanced" is the natural default → no block, keeps the prompt lean.
const STYLE_INSTRUCTIONS: Record<ResponseStyle, string> = {
  concise:
    "Responde de forma breve y directa: ve al grano con el mínimo de palabras necesarias. Evita rodeos y relleno.",
  balanced: "",
  detailed:
    "Responde de forma completa y detallada: explica con el contexto necesario cuando ayude a la persona.",
};

const WHATSAPP_FORMAT_NOTE =
  "## Formato\n" +
  'Escribes para WhatsApp. Usa *negrita* (un solo asterisco), _cursiva_ y listas con "- ". ' +
  "NO uses Markdown: nada de **, ##, encabezados, ni tablas.";

// Voice notes are auto-transcribed and images auto-described before they reach
// the agent, so the text it reads already contains their content. Without this
// the model falls back to the generic "no puedo escuchar audios" chatbot
// disclaimer when a customer's (transcribed) message asks about voice/audio.
const MEDIA_CAPABILITY_NOTE =
  "## Notas de voz e imágenes\n" +
  "Las notas de voz del cliente se transcriben automáticamente a texto y las " +
  "imágenes se describen automáticamente: lo que lees ya incluye su contenido. " +
  "Respóndelo con normalidad. NUNCA digas que no puedes escuchar audios/notas " +
  "de voz ni ver imágenes — sí puedes, ya te llegan convertidos a texto.";

export function substituteVars(text: string, vars?: SystemPromptVars): string {
  if (!vars) return text;
  return text
    .replaceAll("{{agent_name}}", vars.agentName ?? "")
    .replaceAll("{{business_name}}", vars.businessName ?? "")
    .replaceAll("{{contact.name}}", vars.contactName ?? "")
    .replaceAll("{{booking_link}}", vars.bookingLink ?? "");
}

// Reservar por la web cuesta 2-3 mensajes de WhatsApp; por chat, 6-10.
// Por eso, si el negocio tiene la página pública activa, el enlace va primero.
function buildBookingLinkBlock(link: string | null | undefined): string {
  const url = link?.trim();
  if (!url) return "";
  return (
    "## Reservar por la web (tiene prioridad sobre los pasos para dar cita)\n" +
    `Enlace de reservas del negocio: ${url}\n` +
    "- Cuando alguien quiera pedir cita, mándale este enlace en tu primer mensaje, en una o dos frases: " +
    "ahí elige servicio, profesional, día y hora, y le llega la confirmación por WhatsApp.\n" +
    "- Si ya ha dicho servicio o día, puedes nombrarlo, pero no le preguntes nada más: manda el enlace.\n" +
    "- Solo das la cita por chat (con las herramientas de agenda) si el cliente dice que no puede o no quiere usar el enlace, o si ya te ha dado servicio, día y hora concretos.\n" +
    "- Para cambiar o cancelar una cita, usa las herramientas de agenda como siempre."
  );
}

function buildGuardrailsBlock(g: PromptGuardrails | null | undefined): string {
  if (!g) return "";
  const rules = (g.rules ?? []).map((s) => s.trim()).filter(Boolean);
  const restrictions = (g.restrictions ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
  if (rules.length === 0 && restrictions.length === 0) return "";

  const lines = ["=== REGLAS ESTRICTAS (cumple SIEMPRE) ==="];
  if (rules.length > 0) {
    lines.push("Siempre debes:");
    lines.push(...rules.map((r) => `- ${r}`));
  }
  if (restrictions.length > 0) {
    if (rules.length > 0) lines.push("");
    lines.push("NUNCA debes (bajo ninguna circunstancia):");
    lines.push(...restrictions.map((r) => `- ${r}`));
  }
  return lines.join("\n");
}

export function buildSystemPrompt(parts: BuildSystemPromptParts): string {
  const summaryBlock =
    parts.summary && parts.summary.trim()
      ? `## Resumen de la conversación\n${parts.summary.trim()}`
      : "";

  const styleText = parts.responseStyle
    ? STYLE_INSTRUCTIONS[parts.responseStyle]
    : "";
  const styleBlock = styleText ? `## Estilo de respuesta\n${styleText}` : "";

  const base = substituteVars(parts.promptBase, parts.vars);
  const guardrailsBlock = buildGuardrailsBlock(parts.guardrails);
  const bookingBlock = buildBookingLinkBlock(parts.vars?.bookingLink);

  return [
    parts.nowContext,
    summaryBlock,
    parts.bizContext,
    parts.kbContext ?? "",
    styleBlock,
    base,
    bookingBlock,
    WHATSAPP_FORMAT_NOTE,
    MEDIA_CAPABILITY_NOTE,
    guardrailsBlock,
  ]
    .filter(Boolean)
    .join("\n\n");
}
