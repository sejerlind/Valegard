export type Religion = {
  slug: string;
  name: string;
  alsoCalled: string;
  associatedWith: string;
  symbol: string;
  saying: string;
  body: string[];
};

export const RELIGION_INTRO = {
  heading: "Religion in Valegard",
  body: [
    "The religions practiced in Valegard are, for the most part, inherited from the Old World. They were born in kingdoms, villages, forests, roads and cities that humanity no longer inhabits. Many of their oldest temples and sacred places now lie somewhere beyond the Barrier.",
    "Religion did not disappear when humanity retreated to Valegard, but it changed. Many citizens still observe old customs, carry religious symbols or repeat prayers learned from their families without considering themselves particularly devout. A family may keep a small shrine in the home. A smith may touch an old symbol before beginning difficult work. An airship crew may mutter an old traveller's prayer before crossing the Barrier.",
    "For others, the loss of the Old World damaged their faith deeply. Humanity abandoned temples, holy places and entire communities. Old writings speak of gods who answered prayers, sent signs and acted openly in the world, while modern believers often describe the gods as distant or silent.",
    "Different traditions explain that silence differently. Some believe the gods remain present but humanity has stopped listening. Some believe the gods withdrew. Others believe the old stories were never meant to be understood literally. And many simply continue the traditions of their ancestors without expecting an answer.",
  ],
};

export const RELIGION_OUTRO = {
  heading: "Faith in the Modern World",
  body: [
    "The Old World religions are not necessarily exclusive. A person may primarily follow one tradition while still observing the customs of another. A craftsperson devoted to the Maker might offer a Wayfarer prayer before an expedition, marry beneath a Hearthmother blessing and eventually receive Keeper funeral rites.",
    "For most citizens of Valegard, religion exists somewhere between belief, culture and inheritance. The gods may feel distant, but their symbols remain carved into old buildings. Their sayings remain in everyday speech. Their festivals still appear on calendars. Their rituals survive in families that have forgotten why they began.",
    "Beyond the Barrier stand the places where these faiths were once alive: temples, shrines, monasteries, graveyards, pilgrimage roads, sacred groves and forgotten communities.",
    "Valegard inherited their stories. What remains of the world that created those stories is still waiting outside.",
  ],
};

export const RELIGIONS: Religion[] = [
  {
    slug: "the-wayfarer",
    name: "The Wayfarer",
    alsoCalled: "Keeper of the Road, The One Who Walks Ahead",
    associatedWith:
      "Journeys, protection, courage, sacrifice, travellers and safe passage",
    symbol: "A road passing beneath a pair of stylized wings",
    saying: "A road is safe only when the weakest may walk it.",
    body: [
      "The Wayfarer was traditionally worshipped by travellers, messengers, caravan guards, pilgrims and those whose duty required them to leave the safety of home. The faith teaches that courage is not the absence of fear, and that strength is best measured by who is able to walk safely behind you.",
      "Shrines to the Wayfarer once stood along roads, mountain passes and crossroads throughout the Old World. They were usually simple places rather than grand temples. Travellers were encouraged to leave something useful for whoever came next: dry wood, food, lamp oil, directions, repairs or warnings about danger ahead.",
      "The Order of the Gilded Wing is closely tied to the Wayfarer tradition. Its old purpose of protecting roads, settlements, caravans and refugees reflects the faith's belief that those capable of entering danger have a responsibility to protect those who cannot.",
      "Among the Gilded Wing, faith has survived even through the apparent silence of the gods. One of their oldest beliefs is that a vow does not stop being binding simply because nobody answers your prayer. Their Silent Vigil before knighthood reflects this idea: the squire keeps the vigil not to demand a sign, but to demonstrate that the vow will be kept even if no sign ever comes.",
      "The Wayfarer's following has diminished greatly in modern Valegard. There are few roads left to travel and almost no settlements to journey between. Its strongest traditions survive among the Gilded Wing, expedition crews, airship workers and families descended from travellers of the Old World.",
    ],
  },
  {
    slug: "the-hearthmother",
    name: "The Hearthmother",
    alsoCalled: "Lady of the Door, Mother of Embers",
    associatedWith:
      "Home, family, birth, hospitality, food, community and shelter",
    symbol: "A flame burning inside an open doorway",
    saying: "Keep a place at the fire.",
    body: [
      "The Hearthmother represents the place to which people return. Her faith concerns the home, the family and the responsibility of a community to provide safety for its members.",
      "The Hearthmother rarely required enormous temples. Her most important altar was traditionally the household hearth. Public shrines could be found in village halls, markets, inns and other places where communities gathered.",
      "Hospitality was considered sacred. To provide food, warmth and shelter to someone genuinely in need was an act of devotion. Many old customs surrounding marriage, childbirth, adoption and reconciliation between families originate from Hearthmother traditions.",
      "Of the Old World faiths, the Hearthmother adapted most easily to life in Valegard. Humanity may have lost its old kingdoms and lands, but people still have homes, families and neighbors. Even citizens who consider themselves nonreligious often preserve Hearthmother customs, such as leaving a light burning for someone expected home late or placing an ember symbol near a newborn's bed.",
      "Some followers describe Valegard itself as humanity's great hearth: the final home that must never be allowed to go dark.",
    ],
  },
  {
    slug: "the-maker",
    name: "The Maker",
    alsoCalled: "Master of Hands, The First Smith",
    associatedWith: "Craft, invention, labour, repair, architecture and mastery",
    symbol: "A hammer above a turning gear",
    saying: "Leave it better than you found it.",
    body: [
      "The Maker's faith teaches that creation is one of the defining acts of civilization. A sword, bridge, medicine, machine or simple tool has value because someone understood a problem well enough to create an answer.",
      "Smiths, masons, carpenters, engineers, artificers and artisans traditionally worshipped the Maker. Workshops often contained small shrines constructed by the workers themselves. Buying such a shrine was considered missing the point.",
      "Repair is nearly as important as creation. Older teachings hold that maintaining a useful object honors both the material from which it was made and the hands that first shaped it.",
      "The Maker remains one of the stronger faiths in Valegard. The city survives through constant construction, repair and reuse. Airships must be maintained, machinery kept running, buildings reinforced and valuable materials used carefully.",
      "Modern followers disagree over industrial production. Traditionalists emphasize individual mastery and responsibility for one's work, while others believe the enormous workshops and machinery that keep millions of people alive are the greatest monuments the Maker could receive.",
    ],
  },
  {
    slug: "the-lantern",
    name: "The Lantern",
    alsoCalled: "Bearer of the First Light, The Watching Flame",
    associatedWith:
      "Knowledge, truth, medicine, discovery, teaching and observation",
    symbol: "An open lantern containing an eye-shaped flame",
    saying: "Light what you can. Do not pretend to see what remains dark.",
    body: [
      "The Lantern represents knowledge used to push back ignorance. Scholars, physicians, teachers, cartographers and explorers were traditionally among its followers.",
      "Lantern temples often served practical purposes. Many doubled as schools, archives, hospitals or observatories. Recording knowledge was treated as a moral responsibility because a discovery that dies with its discoverer benefits nobody.",
      "The Lantern remains present in modern Valegard, particularly among scholars and healers, although many institutions that grew from the faith are now largely secular.",
      "Some modern followers see the lands beyond the Barrier as the greatest unanswered question humanity has ever faced. Every ruined archive, unknown organism and forgotten settlement contains something that can expand what Valegard understands about the world.",
      "Followers disagree over whether all knowledge should be shared. Some believe even dangerous discoveries must be preserved, while others argue that certain knowledge can be too dangerous to spread.",
    ],
  },
  {
    slug: "the-keeper-below",
    name: "The Keeper Below",
    alsoCalled: "The Last Host, Keeper of Names",
    associatedWith: "Death, burial, remembrance, ancestors and mourning",
    symbol: "A closed door beneath a single star",
    saying: "A name remembered is not yet lost.",
    body: [
      "The Keeper Below is associated with death, but is not traditionally regarded as evil. The Keeper is described as the final host. Every person eventually arrives at the same door, and no guest is refused.",
      "Keeper priests traditionally maintained graveyards, recorded names and assisted families through mourning. The destruction of a person's name or grave was considered particularly cruel because it attempted to erase them a second time.",
      "The retreat into Valegard transformed the faith. Countless people died beyond the Barrier, many without burial, and countless more left graves and ancestors behind when they fled.",
      "Space inside Valegard also makes traditional graveyards difficult to maintain. Modern Keeper traditions therefore emphasize memorial walls, ashes, family records, names and small personal objects.",
      "For many followers, preserving the identity of the forgotten dead has become one of the faith's most important duties. Old lists of residents, military records and family registers can carry enormous religious importance because they restore names that history nearly erased.",
    ],
  },
  {
    slug: "the-wild-one",
    name: "The Wild One",
    alsoCalled: "The Horned Green, The Root Without End",
    associatedWith:
      "Nature, beasts, seasons, growth, hunting, harvest, survival and change",
    symbol: "A branch and an antler curving together into a circle",
    saying: "Nothing living remains unchanged.",
    body: [
      "Before humanity's retreat, the Wild One represented the relationship between people and the natural world. Farmers, hunters, shepherds, druids and forest communities all practiced different forms of the faith.",
      "There was never a single centralized church. Worship changed greatly between regions, reflecting the landscapes and creatures around each community.",
      "No major Old World faith was challenged more directly by the loss of the world outside. The wilderness beyond the Barrier is precisely what modern humanity fears. Forests have swallowed roads, unfamiliar creatures inhabit abandoned lands and entire environments have become hostile.",
      "Followers disagree strongly about what this means. Some believe the Wild One turned against humanity. Others believe humanity broke its relationship with nature first. Some argue that whatever is happening beyond the Barrier is not natural at all. Others maintain that nature was never obligated to be safe or kind.",
      "The faith is relatively small in Valegard and is sometimes regarded with suspicion. Nevertheless, hunters, herbalists, druids and people who regularly travel beyond the Barrier have begun taking its old teachings more seriously again.",
    ],
  },
  {
    slug: "the-judge",
    name: "The Judge",
    alsoCalled: "Keeper of Oaths, The Crowned Scale",
    associatedWith: "Law, oaths, rulership, justice, contracts and civic duty",
    symbol: "Balanced scales beneath a simple crown",
    saying: "An oath weighs the same when no one is watching.",
    body: [
      "The Judge represents the belief that civilization depends on promises that survive individual convenience. Kings, magistrates, soldiers, guild officials and witnesses once invoked the Judge when making formal oaths.",
      "Temples of the Judge commonly stood near courts, city halls and royal institutions. Their clergy often served as neutral witnesses to contracts, treaties and sworn agreements.",
      "The destruction of the old kingdoms greatly weakened the faith. Valegard inherited survivors from many nations, each with their own laws, rulers and traditions. The institutions that once gave the Judge enormous political influence simply no longer exist.",
      "The faith survives through legal traditions, military ceremonies, contracts and old families that still take formal oaths seriously. Traditional followers believe abandoning old obligations contributed to civilization's collapse. Reformers argue that laws and oaths exist to protect living people, not preserve the authority of kingdoms that vanished centuries ago.",
    ],
  },
];
