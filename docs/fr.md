# Blockchain.com

Suivez le **solde de vos adresses Bitcoin** dans Gladys : le montant en BTC, sa valeur dans votre devise, le
nombre de transactions et la date de la dernière, lus sur l'API publique de
[Blockchain.com](https://www.blockchain.com), avec [mempool.space](https://mempool.space) en secours. Sans
compte ni clé d'API.

Cette intégration ne suit que des **adresses**. Pour les frais, la mempool, les blocs et le réseau, voir
l'intégration **Bitcoin Monitor** du store : les deux peuvent être installées côte à côte.

**Lecture seule** : l'intégration ne lit que des données publiques et ne demande jamais de clé privée, de
phrase de récupération ni de fichier de portefeuille. Elle ne peut rien envoyer. Non affiliée à
Blockchain.com.

## Ce que vous obtenez

- Un **appareil par adresse**, sous le nom que vous lui donnez : solde en BTC, valeur dans votre devise (euro,
  dollar, livre sterling, franc suisse, dollar canadien ou australien, yen), nombre de transactions et date de
  la dernière, avec leur historique.
- Un appareil **total** quand vous suivez plusieurs adresses : la somme des soldes et sa valeur.
- Un **widget de tableau de bord** qui liste les adresses avec leur solde et leur valeur, et le total.
- Deux **déclencheurs de scène** : fonds reçus et fonds envoyés sur une adresse.
- Une **action de scène** : lire le solde d'une adresse (ou le total) en une phrase à envoyer par message ou à
  faire lire à voix haute.

## Prérequis

- Gladys Assistant 5.1 ou plus récent.
- Un accès à Internet depuis la machine de Gladys (l'intégration lit `blockchain.info` et `mempool.space`).

## Configuration

### Réglages

| Réglage                  | Effet                                                                                                            |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Adresses Bitcoin         | Séparées par des points-virgules, 20 au plus, chacune avec un nom facultatif : `Épargne : bc1q… ; Dons : 3J98…`. |
| Devise de la valeur      | EUR, USD, GBP, CHF, CAD, AUD ou JPY (EUR par défaut), au cours du bitcoin de Blockchain.com.                     |
| Fréquence de mise à jour | De 5 à 60 minutes (10 par défaut).                                                                               |
| Langue des textes        | Noms des appareils et des fonctionnalités (à leur création) et textes envoyés aux scènes. Français par défaut.   |

Tous les types d'adresses du réseau principal sont acceptés : anciennes (`1…`), P2SH (`3…`), SegWit (`bc1q…`)
et Taproot (`bc1p…`). La somme de contrôle de chaque adresse est vérifiée : une adresse avec une faute de
frappe est ignorée, et le statut de l'intégration la cite. Les clés publiques étendues (xpub) et les adresses
de testnet ne sont pas prises en charge.

Enregistrez, puis ouvrez l'onglet **Découverte** de l'intégration et créez les appareils voulus.

Le bouton **Afficher les soldes maintenant** de la configuration lit toutes les adresses d'un coup et dit
quelle source a répondu.

### Confidentialité

Les adresses suivies sont envoyées à Blockchain.com (et à mempool.space quand Blockchain.com ne répond pas) à
chaque lecture : ces services peuvent les relier à l'adresse IP publique de votre maison. Seules des adresses
publiques partent, jamais rien qui permette de dépenser vos bitcoins. Les adresses et leurs derniers soldes
sont gardés dans le volume de données de l'intégration, sur votre Gladys.

## Appareils

| Fonctionnalité       | Type                | Description                                                         |
| -------------------- | ------------------- | ------------------------------------------------------------------- |
| Solde                | Monnaie, en bitcoin | Transactions confirmées et non confirmées, comme Blockchain.com.    |
| Valeur               | Monnaie             | Solde multiplié par le cours du bitcoin, arrondi au centime.        |
| Transactions         | Compteur            | Nombre de transactions de l'adresse.                                |
| Dernière transaction | Texte               | Date et heure de la dernière transaction, dans le fuseau de Gladys. |

L'appareil total n'a que le solde et la valeur. Les noms des fonctionnalités sont donnés à leur création, dans
la langue de la configuration. Changer de devise change l'unité de la valeur : Gladys propose alors de
**mettre à jour** l'appareil dans l'onglet Découverte.

## Widget de tableau de bord

**Soldes Bitcoin** liste les adresses suivies avec leur solde et leur valeur, puis le total, sous les noms
donnés dans Gladys. Touchez une ligne pour voir l'adresse complète, ses transactions et la date de la dernière,
et un lien vers l'explorateur de Blockchain.com. Deux réglages masquent la valeur et le total. Le widget
affiche 8 lignes au plus : au-delà de 7 adresses, le total reste sur la dernière ligne.

## Déclencheurs de scène

- **Bitcoin : fonds reçus** : le solde d'une adresse a augmenté.
- **Bitcoin : fonds envoyés** : le solde d'une adresse a baissé.

Choisissez une adresse, ou aucune pour toutes. Une transaction non confirmée compte déjà : le déclencheur part à la lecture qui suit la transaction (toutes les 10 minutes par défaut). Un
mouvement fait pendant que Gladys était arrêtée déclenche au démarrage suivant.

Variables : nom de l'adresse, l'adresse, montant (BTC), nouveau solde (BTC), montant en devise, devise, et une
phrase toute faite (« Épargne a reçu 0,015 BTC (774,08 €). Solde : 0,19769271 BTC. »).

## Actions de scène

**Bitcoin : lire un solde** donne le solde d'une adresse (ou le total) et sa valeur : une phrase, le solde en
BTC, la valeur et la devise, à utiliser dans les actions suivantes de la scène.

## Exemples de scènes

- Recevoir un message à l'arrivée d'un paiement : déclencheur **Bitcoin : fonds reçus** sur l'adresse, puis
  **Envoyer un message** avec la phrase du déclencheur.
- Chaque dimanche matin, faire lire le total : déclencheur à heure fixe, action **Bitcoin : lire un solde** sur
  l'appareil total, puis **Dire une phrase** avec son texte.
- Surveiller un portefeuille froid : déclencheur **Bitcoin : fonds envoyés** sur son adresse, puis une
  notification. Une telle adresse ne devrait jamais rien envoyer.

## Sources de données et limites d'utilisation

- **Blockchain.com** : l'API publique (`multiaddr`, `rawaddr`, `ticker`), sans clé. Blockchain.com demande de
  ne pas dépasser une requête toutes les 10 secondes ; l'intégration en fait deux par lecture, toutes les 5 minutes au plus, plus la dernière transaction de 3 adresses qui ont bougé au plus, espacées. Un refus (HTTP 429) laisse Blockchain.com tranquille pendant une heure.
- **mempool.space** : l'API REST publique, utilisée quand Blockchain.com ne répond pas, une requête par adresse,
  espacées. mempool.space applique une limite d'usage raisonnable.
- Le cours est le dernier cours du bitcoin de la source, relu à chaque lecture. Il est indicatif.

Les deux sources peuvent compter une adresse un peu différemment (transactions non confirmées, récompense
inutilisable du premier bloc) : quand la source change, la nouvelle lecture est un nouveau point de départ et
ne déclenche rien.

## Dépannage

- **Aucun appareil dans l'onglet Découverte** : vérifiez que les adresses sont enregistrées et valides ; le
  statut de l'intégration liste les entrées ignorées.
- **« Blockchain.com ne répond pas »** dans le statut : les soldes sont lus sur mempool.space en attendant.
- **« Ni Blockchain.com ni mempool.space ne répondent »** : vérifiez l'accès à Internet de la machine de Gladys.
  Les derniers soldes sont gardés.
- **La valeur manque** : aucun cours du bitcoin n'a encore été lu ; elle revient à la lecture suivante.
- Journaux détaillés : `LOG_LEVEL=debug` sur le conteneur.

## Limites

- Adresses du réseau principal Bitcoin seulement : pas de xpub, pas d'autre cryptomonnaie, pas de testnet.
- 20 adresses au plus.
- Un solde suit les transactions vues par la source : une transaction non confirmée remplacée ou abandonnée le
  fait revenir, et déclenche dans l'autre sens.
- Cours et soldes sont donnés à titre indicatif : pas pour la comptabilité ni pour les impôts.
