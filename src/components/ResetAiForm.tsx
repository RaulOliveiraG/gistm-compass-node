import { RotateCcw } from "lucide-react";
import { SubmitButton } from "@/components/SubmitButton";
import { resetInstallationAi, resetRequirementAi } from "@/app/instalacoes/[installationId]/requisitos/actions";

/**
 * "Zerar avaliação da IA": fica fechado até a pessoa abrir, pede confirmação
 * explícita (caixa obrigatória) e deixa escolher se as decisões já validadas
 * ficam. Não usa diálogo do navegador.
 */
export function ResetAiForm({
  scope,
  installationId,
  requirementId,
  lang,
}: {
  scope: "requirement" | "installation";
  installationId: string;
  requirementId?: string;
  lang: "pt" | "en";
}) {
  const en = lang === "en";
  const whole = scope === "installation";
  return (
    <details className="group rounded-lg border border-mineral-200 bg-white text-xs">
      <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-2 font-medium text-mineral-600 hover:text-state-bad">
        <RotateCcw size={13} />
        {whole
          ? en
            ? "Reset the AI assessment of this structure"
            : "Zerar a avaliação da IA desta estrutura"
          : en
            ? "Reset the AI assessment of this requirement"
            : "Zerar a avaliação da IA deste requisito"}
      </summary>
      <form action={whole ? resetInstallationAi : resetRequirementAi} className="space-y-2.5 border-t border-mineral-100 px-3 py-3">
        <input type="hidden" name="installationId" value={installationId} />
        {requirementId && <input type="hidden" name="requirementId" value={requirementId} />}
        <p className="text-mineral-600">
          {en
            ? `Deletes the AI suggestion, the suggested criteria table and the evidence the AI linked${whole ? ", for every requirement in the current cycle" : ""}. Documents, evidence linked by people, action plans, comments and the audit trail are kept. "Not applicable" marks that come from the structure profile are redone.`
            : `Apaga a sugestão da IA, a tabela de critérios sugerida e as evidências que a IA vinculou${whole ? ", em todos os requisitos do ciclo atual" : ""}. Documentos, evidências vinculadas por pessoas, planos de ação, comentários e a trilha de auditoria ficam. As marcações "Não se aplica" que vêm do perfil da estrutura são refeitas.`}
        </p>
        <label className="flex items-start gap-2 text-mineral-700">
          <input type="checkbox" name="keepValidated" defaultChecked className="mt-0.5" />
          <span>
            {en
              ? "Keep the decisions already validated by a reviewer (only their AI suggestion is cleared)."
              : "Manter as decisões já validadas por uma pessoa (só a sugestão da IA delas é apagada)."}
          </span>
        </label>
        <label className="flex items-start gap-2 font-medium text-mineral-800">
          <input type="checkbox" name="confirm" required className="mt-0.5" />
          <span>
            {en
              ? "I understand this cannot be undone; the assessment will have to be run again."
              : "Entendo que não dá para desfazer; a análise terá de ser rodada de novo."}
          </span>
        </label>
        <SubmitButton
          pendingLabel={en ? "Resetting…" : "Zerando…"}
          className="rounded-lg border border-state-bad px-3 py-1.5 font-medium text-state-bad hover:bg-state-bad-soft"
        >
          {en ? "Reset AI assessment" : "Zerar avaliação da IA"}
        </SubmitButton>
      </form>
    </details>
  );
}
