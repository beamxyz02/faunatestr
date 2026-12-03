/* =====================================================================
   FAUNAGUESSR ANIMAL DATABASE  (15 animals, test set)

   Field guide:
     name        Common name. This is what players type and what the board shows.
     scientific  "Genus species". The genus (first word) drives the YELLOW
                 "same genus" result in the Species column.
     continents  Native range. Marine animals list the continents whose
                 coastal waters they live in.
                 Allowed: Africa, Asia, Europe, North America, South America,
                          Oceania, Antarctica
     habitats    Allowed: Savanna, Grassland, Forest, Rainforest, Desert,
                          Mountains, Tundra, Polar, Wetland, Freshwater,
                          Ocean, Coast
     diet        Carnivore, Herbivore, Omnivore, Insectivore, Piscivore
     iucn        LC, NT, VU, EN, CR, EW, DD  (IUCN Red List code)
     class / order / family   Scientific (Latin) names
     weight      Typical adult weight in kilograms (decimals are fine, e.g. 0.1)
     wiki        Wikipedia article title (for the info card + link)
     hints       Three clues, vaguest first. Never name the animal.
     image       (optional) local path or URL that replaces the Wikipedia photo
     imagePos    (optional) which part of the photo the small square in the
                 last-guess box focuses on, when the animal gets cut off.
                 Any CSS object-position value:
                   "top", "bottom", "left", "right", "center" (default),
                   "left top", "right bottom", ...
                   or percentages, e.g. "30% 20%" (30% from left, 20% from top)
                 e.g.  imagePos: "top",
   ===================================================================== */
const ANIMALS = [
  {
    name: "Lion",
    scientific: "Panthera leo",
    continents: ["Africa", "Asia"],
    habitats: ["Savanna", "Grassland"],
    diet: "Carnivore",
    iucn: "VU",
    class: "Mammalia",
    order: "Carnivora",
    family: "Felidae",
    weight: 160,
    wiki: "Lion",
    hints: [
      "It is the only cat that lives in large social groups.",
      "A small, isolated population survives in India's Gir Forest.",
      "Adult males are known for their manes, which darken with age."
    ]
  },
  {
    name: "Tiger",
    scientific: "Panthera tigris",
    continents: ["Asia"],
    habitats: ["Forest", "Grassland", "Wetland"],
    diet: "Carnivore",
    iucn: "EN",
    class: "Mammalia",
    order: "Carnivora",
    family: "Felidae",
    weight: 175,
    wiki: "Tiger",
    hints: [
      "It is the largest living cat species.",
      "Unlike most cats, it is a strong swimmer and often bathes to cool off.",
      "Its stripes are on its skin as well as its fur."
    ]
  },
  {
    name: "Jaguar",
    scientific: "Panthera onca",
    continents: ["North America", "South America"],
    habitats: ["Rainforest", "Forest", "Wetland"],
    diet: "Carnivore",
    iucn: "NT",
    class: "Mammalia",
    order: "Carnivora",
    family: "Felidae",
    weight: 80,
    wiki: "Jaguar",
    hints: [
      "It is the largest cat in the Americas.",
      "It often kills by biting straight through its prey's skull.",
      "The rosettes on its coat usually have small spots inside them."
    ]
  },
  {
    name: "Grey wolf",
    scientific: "Canis lupus",
    continents: ["North America", "Europe", "Asia"],
    habitats: ["Forest", "Tundra", "Grassland", "Mountains"],
    diet: "Carnivore",
    iucn: "LC",
    class: "Mammalia",
    order: "Carnivora",
    family: "Canidae",
    weight: 40,
    wiki: "Wolf",
    hints: [
      "It is the wild ancestor of a very common pet.",
      "It lives and hunts in family groups led by a breeding pair.",
      "It was reintroduced to Yellowstone National Park in 1995."
    ]
  },
  {
    name: "Brown bear",
    scientific: "Ursus arctos",
    continents: ["North America", "Europe", "Asia"],
    habitats: ["Forest", "Mountains", "Tundra"],
    diet: "Omnivore",
    iucn: "LC",
    class: "Mammalia",
    order: "Carnivora",
    family: "Ursidae",
    weight: 250,
    wiki: "Brown bear",
    hints: [
      "Coastal populations gorge on spawning salmon every summer.",
      "It has a muscular hump over its shoulders, used for digging.",
      "The grizzly and the Kodiak are both populations of this species."
    ]
  },
  {
    name: "Polar bear",
    scientific: "Ursus maritimus",
    continents: ["North America", "Europe", "Asia"],
    habitats: ["Polar", "Ocean"],
    diet: "Carnivore",
    iucn: "VU",
    class: "Mammalia",
    order: "Carnivora",
    family: "Ursidae",
    weight: 450,
    wiki: "Polar bear",
    hints: [
      "It is counted as a marine mammal because it spends most of its life on sea ice.",
      "Its skin is black underneath its fur.",
      "Ringed seals make up most of its diet."
    ]
  },
  {
    name: "African bush elephant",
    scientific: "Loxodonta africana",
    continents: ["Africa"],
    habitats: ["Savanna", "Grassland", "Forest", "Desert"],
    diet: "Herbivore",
    iucn: "EN",
    class: "Mammalia",
    order: "Proboscidea",
    family: "Elephantidae",
    weight: 6000,
    wiki: "African bush elephant",
    hints: [
      "It is the largest living land animal.",
      "Its huge ears radiate heat and help keep it cool.",
      "Both males and females of this species grow tusks."
    ]
  },
  {
    name: "Giraffe",
    scientific: "Giraffa camelopardalis",
    continents: ["Africa"],
    habitats: ["Savanna", "Grassland"],
    diet: "Herbivore",
    iucn: "VU",
    class: "Mammalia",
    order: "Artiodactyla",
    family: "Giraffidae",
    weight: 1000,
    wiki: "Giraffe",
    hints: [
      "It is the tallest living land animal.",
      "Its neck has only seven vertebrae, the same number as most mammals.",
      "Its dark tongue can be around 45 cm long."
    ]
  },
  {
    name: "Common bottlenose dolphin",
    scientific: "Tursiops truncatus",
    continents: ["North America", "South America", "Europe", "Africa", "Asia", "Oceania"],
    habitats: ["Ocean", "Coast"],
    diet: "Piscivore",
    iucn: "LC",
    class: "Mammalia",
    order: "Artiodactyla",
    family: "Delphinidae",
    weight: 250,
    wiki: "Common bottlenose dolphin",
    hints: [
      "It finds its prey using echolocation.",
      "Some populations carry marine sponges as tools while foraging.",
      "Each individual develops a signature whistle that works like a name."
    ]
  },
  {
    name: "Red kangaroo",
    scientific: "Osphranter rufus",
    continents: ["Oceania"],
    habitats: ["Desert", "Grassland"],
    diet: "Herbivore",
    iucn: "LC",
    class: "Mammalia",
    order: "Diprotodontia",
    family: "Macropodidae",
    weight: 50,
    wiki: "Red kangaroo",
    hints: [
      "It is the largest living marsupial.",
      "It can cover around 8 metres in a single bound.",
      "Females can pause a pregnancy until conditions improve."
    ]
  },
  {
    name: "Emperor penguin",
    scientific: "Aptenodytes forsteri",
    continents: ["Antarctica"],
    habitats: ["Polar", "Ocean"],
    diet: "Piscivore",
    iucn: "NT",
    class: "Aves",
    order: "Sphenisciformes",
    family: "Spheniscidae",
    weight: 30,
    wiki: "Emperor penguin",
    hints: [
      "It is the tallest and heaviest species in its family.",
      "Males keep the egg warm on their feet through the winter, without eating.",
      "It can dive deeper than 500 metres."
    ]
  },
  {
    name: "Bald eagle",
    scientific: "Haliaeetus leucocephalus",
    continents: ["North America"],
    habitats: ["Forest", "Wetland", "Coast"],
    diet: "Piscivore",
    iucn: "LC",
    class: "Aves",
    order: "Accipitriformes",
    family: "Accipitridae",
    weight: 4.5,
    wiki: "Bald eagle",
    hints: [
      "It is the national bird of the United States.",
      "It builds the largest nests of any North American bird.",
      "Its white head feathers only appear when it is about five years old."
    ]
  },
  {
    name: "Komodo dragon",
    scientific: "Varanus komodoensis",
    continents: ["Asia"],
    habitats: ["Savanna", "Forest"],
    diet: "Carnivore",
    iucn: "EN",
    class: "Reptilia",
    order: "Squamata",
    family: "Varanidae",
    weight: 70,
    wiki: "Komodo dragon",
    hints: [
      "It is the largest living lizard.",
      "It lives on only a handful of islands in Indonesia.",
      "Females can lay fertile eggs without ever meeting a male."
    ]
  },
  {
    name: "Great white shark",
    scientific: "Carcharodon carcharias",
    continents: ["North America", "South America", "Europe", "Africa", "Asia", "Oceania"],
    habitats: ["Ocean", "Coast"],
    diet: "Carnivore",
    iucn: "VU",
    class: "Chondrichthyes",
    order: "Lamniformes",
    family: "Lamnidae",
    weight: 1100,
    wiki: "Great white shark",
    hints: [
      "It is the largest known predatory fish.",
      "It can keep parts of its body warmer than the water around it.",
      "A 1975 Steven Spielberg film made it infamous."
    ]
  },
  {
    name: "Axolotl",
    scientific: "Ambystoma mexicanum",
    continents: ["North America"],
    habitats: ["Freshwater"],
    diet: "Carnivore",
    iucn: "CR",
    class: "Amphibia",
    order: "Urodela",
    family: "Ambystomatidae",
    weight: 0.1,
    wiki: "Axolotl",
    hints: [
      "It keeps its larval features, including feathery external gills, as an adult.",
      "It can regrow entire limbs and even parts of its heart and brain.",
      "In the wild it survives only in the canals of Xochimilco, near Mexico City."
    ]
  }
];
