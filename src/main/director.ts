// Règles du Directeur, sans modèle : un petit modèle local refusait les ordres.
const GREETING = /^(salut|bonjour|bonsoir|coucou|hello|merci|ok|d'accord|super|ça va|ca va)\b[\s!.?]*$/i;
const QUESTION = /^(comment|pourquoi|qu['’]est|c['’]est quoi|est[- ]ce que (tu|vous) (es|êtes)|qui |combien|où |quand |quel)/i;
const ACTION = /(cr[ée]+|fai[st]|code|programme|[ée]cri|d[ée]velopp|pr[ée]par|r[ée]dig|corrig|am[ée]lior|analys|cherche|construi|g[ée]n[èe]r|ajout|r[ée]par|planifi|dessine|test)/i;
const CODE = /(code|programme|script|jeu|application|appli|site|python|javascript|html|bug|fonction|logiciel|pong)/i;

/** Tout message est un ordre, sauf salutation ou question sans verbe d'action. */
export function isOrder(text: string) {
  const t = text.trim();
  return !GREETING.test(t) && !(QUESTION.test(t) && !ACTION.test(t));
}
export const isCode = (goal: string) => CODE.test(goal);

export const DEPARTMENTS = ['Direction', 'Recherche', 'Marketing', 'Création', 'Développement', 'Finance', 'Administration', 'Automatisation', 'Sécurité'];
export type Planned = { title: string; department: string; role: string };

/** Une mission réunit au moins deux agents ; le code est toujours relu par un autre. */
export function completePlan(raw: any, goal: string): Planned[] {
  let tasks: Planned[] = (Array.isArray(raw?.tasks) ? raw.tasks : []).filter((t: any) => t?.title).slice(0, 4).map((t: any) => ({
    title: String(t.title), department: DEPARTMENTS.includes(t.department) ? t.department : 'Direction', role: String(t.role || 'Agent polyvalent'),
  }));
  const short = goal.slice(0, 120);
  if (isCode(goal)) {
    if (!tasks.some(t => t.department === 'Développement')) tasks.unshift({ title: `Écrire le programme complet : ${short}`, department: 'Développement', role: 'Développeur' });
    tasks = tasks.slice(0, 4);
    tasks.push({ title: `Relire, tester et corriger le programme : ${short}`, department: 'Sécurité', role: 'Relecteur de code' });
  } else {
    if (!tasks.length) tasks.push({ title: `Réaliser : ${short}`, department: 'Recherche', role: 'Chargé de mission' });
    if (tasks.length < 2) tasks.push({ title: `Relire et améliorer le résultat : ${short}`, department: 'Administration', role: 'Relecteur' });
  }
  return tasks;
}
