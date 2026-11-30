# ADR-0001: Monólito modular em camadas dentro do app atual
**Contexto:** ~2,5 mil linhas, um time, gargalo é o tempo da IA, não a escala. Componentes gravavam direto no banco e a lógica de IA estava misturada com persistência em `contas.functions.ts`.
**Alternativas:** manter estrutura plana; serviços separados; monólito modular.
**Decisão:** `src/modules/<contexto>/{domain,application,infrastructure}`; server functions continuam em `src/lib/*.functions.ts` como fronteira fina. Casos de uso dependem de portas (`ports.ts`), não de Supabase.
**Consequências:** casos de uso testáveis com dublês; nenhuma infra nova. Contextos sem caso de uso real não ganham pasta.
