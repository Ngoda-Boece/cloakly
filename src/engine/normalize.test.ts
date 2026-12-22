import { describe, expect, it } from "vitest";
import { analyzeMessage, type AnalysisSettings } from "./analysis";
import { createAliasRegistry } from "./anonymize";
import { ALL_CATEGORIES, detectSecrets, detectSensitiveData } from "./detect";
import { normalizeForDetection } from "./normalize";
import { protect } from "./protect";

// Données synthétiques. Les caractères spéciaux sont écrits en \u pour rester visibles ici.

const settings: AnalysisSettings = { categories: ALL_CATEGORIES, customTerms: ["Projet Aurore"], level: "balanced" };

function sanitize(text: string) {
  const aliases = createAliasRegistry();
  const { entities, kept } = analyzeMessage(text, settings, null, aliases);
  const protection = protect(text, entities, settings, aliases, kept);
  expect(protection.verified).toBe(true);
  return protection.sanitized;
}

const MESSAGES: [string, string][] = [
  ["Appelle au 06 12 34 56 78 demain", "Appelle au [TELEPHONE_1] demain"],
  ["Mon IBAN FR76 3000 6000 0112 3456 7890 189 merci", "Mon IBAN [IBAN_1] merci"],
  ["Ma carte 4111 1111 1111 1111 refusée", "Ma carte [CARTE_BANCAIRE_1] refusée"],
  ["Mon NIR 1 84 12 76 451 089 46 svp", "Mon NIR [IDENTIFIANT_ADMINISTRATIF_1] svp"],
  ["Le mot de passe : Xy#12abcZ fin", "Le mot de passe : [SECRET_1] fin"],
  ["Le Projet Aurore avance", "Le [TERME_CONFIDENTIEL_1] avance"],
];

describe("texte collé avec des caractères typographiques", () => {
  it.each([
    ["espace insécable", "\u00a0"],
    ["espace fine insécable", "\u202f"],
    ["espace fine", "\u2009"],
  ])("masque les données séparées par une %s", (_name, space) => {
    for (const [message, expected] of MESSAGES) {
      expect(sanitize(message.replaceAll(" ", space))).toBe(expected.replaceAll(" ", space));
    }
  });

  it("masque un numéro écrit avec des tirets typographiques", () => {
    expect(sanitize("Tél. 06\u201112\u201134\u201156\u201178")).toBe("Tél. [TELEPHONE_1]");
    expect(sanitize("Tél. 06\u201312\u201334\u201356\u201378")).toBe("Tél. [TELEPHONE_1]");
  });

  it("ignore les caractères invisibles et les masque avec la donnée", () => {
    expect(sanitize("Écris à paul\u200b.durand@ac\u00adme.fr stp")).toBe("Écris à [EMAIL_1] stp");
    const key = "sk-proj-abcdefghij\u200bklmnopqrstuvwxyz0123";
    expect(detectSecrets(`clé ${key} ok`).map((entity) => entity.value)).toEqual([key]);
  });

  it("lit les accents décomposés (texte copié depuis un PDF ou macOS)", () => {
    expect(sanitize("Je suis née le 12 mars 1987 à Lyon".normalize("NFD"))).toContain("[DATE_NAISSANCE_1]");
  });

  it("donne le même alias à deux écritures d'une même valeur", () => {
    expect(sanitize("Tél. 06 12 34 56 78 puis 06\u00a012\u00a034\u00a056\u00a078")).toBe("Tél. [TELEPHONE_1] puis [TELEPHONE_1]");
  });

  it("rapporte les positions au texte d'origine", () => {
    const text = "e\u0301te\u0301 \u200b\u{1f468}\u200d\u{1f469} : a\u200bb@c.fr";
    const [email] = detectSensitiveData(text, settings);
    expect(text.slice(email.start, email.end)).toBe("a\u200bb@c.fr");
    expect(normalizeForDetection("rien de spécial").text).toBe("rien de spécial");
  });
});

describe("formats qui échappaient aux règles", () => {
  it.each([
    ["Email:paul@acme.fr", "Email:[EMAIL_1]"],
    ["mailto:paul@acme.fr", "mailto:[EMAIL_1]"],
    ["Écris à zoé@société.fr", "Écris à [EMAIL_1]"],
    ["IBAN FR76-3000-6000-0112-3456-7890-189", "IBAN [IBAN_1]"],
    ["Carte 4111.1111.1111.1111", "Carte [CARTE_BANCAIRE_1]"],
    ["NIR 1.84.12.76.451.089.46", "NIR [IDENTIFIANT_ADMINISTRATIF_1]"],
    ["Tél : 0612 345 678", "Tél : [TELEPHONE_1]"],
    ["Tél : (06) 12 34 56 78", "Tél : [TELEPHONE_1]"],
    ["Serveur 2001:db8:85a3::8a2e:370:7334.", "Serveur [ADRESSE_IP_1]."],
  ])("%s", (message, expected) => {
    expect(sanitize(message)).toBe(expected);
  });

  it.each([
    ["mot de passe : pa(ss)1234", "mot de passe : [SECRET_1]"],
    ["(mdp : soleil.lune.mars)", "(mdp : [SECRET_1])"],
    ['password: "foo[1]bar#99"', 'password: "[SECRET_1]"'],
    ["mdp Xy#12abcZ", "mdp [SECRET_1]"],
    ["redis://:s3cr3tpass@cache:6379", "redis://:[SECRET_1]@cache:6379"],
    ["postgres://bob:p@ss99@db/app", "postgres://bob:[SECRET_1]@db/app"],
  ])("secret : %s", (message, expected) => {
    expect(sanitize(message)).toBe(expected);
  });

  it.each([
    "Le résultat est 37.7749295000001 ou 1.841276451089",
    "Rendez-vous le 01/02/2026 à 10:30:00",
    "Rappelle-moi le 01/02/2026 10 fois",
    "mdp = getPass()",
    "mdp = config['cle']",
    "const password = user.password;",
    "J'ai oublié mon mot de passe Wi-Fi",
    "Le mot de passe est expiré.",
    "std::vector et fe80::1 en local",
  ])("ne masque pas à tort : %s", (message) => {
    expect(sanitize(message)).toBe(message);
  });
});
