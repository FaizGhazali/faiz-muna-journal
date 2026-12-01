// Stable dish keys also identify these meals in the journal and in saved meal sets.
// Each row pairs the reason for choosing the food with a practical way to order or serve it.
const breakfast = [
  ["thosai-dhal", "Thosai, dhal and jambu batu", "Dhal supplies folate and plant iron. Vitamin C in guava helps your body absorb that iron.", "At a mamak, order plain thosai with extra dhal. Have washed guava alongside."],
  ["banana-oats", "Oats with milk, banana and peanuts", "Oats and banana add fibre. Milk adds calcium and the nuts add protein.", "Simmer oats in pasteurised milk. Slice in a small banana and scatter crushed peanuts on top."],
  ["egg-toast", "Roti telur on wholemeal toast", "Egg supplies protein and choline. Wholemeal bread adds fibre.", "Cook the egg until firm, add tomato slices and serve on toast. Have an orange alongside."],
  ["chicken-bubur", "Bubur ayam with sawi", "Soft rice can be easier to manage on a queasy morning. Chicken adds protein.", "Ask for shredded cooked chicken and extra cooked greens. Start with a small bowl."],
  ["idli", "Idli with dhal and an orange", "Steamed idli provides carbohydrate. Lentils add protein and the orange supplies vitamin C.", "Order idli with a bowl of dhal at a South Indian stall. Peel the orange when ready to eat."],
  ["ubi-egg", "Steamed keledek, egg and milk", "Sweet potato adds fibre and carbohydrate. Egg and milk provide protein.", "Steam the sweet potato, boil the egg until firm and pour a glass of pasteurised milk."],
  ["bihun-egg", "Bihun sup with egg and sawi", "Noodles provide energy, while egg and greens round out a bowl of broth.", "Ask for a fully cooked egg and extra sawi. Have it freshly served and hot."],
  ["chapati-breakfast", "Chapati, chickpeas and tomato", "Chickpeas provide plant protein and iron. Tomato adds vitamin C.", "Choose wholemeal chapati and chickpea curry. Ask for extra cooked tomato."],
  ["papaya-oats", "Papaya and yoghurt oat bowl", "Plain yoghurt provides calcium. Ripe papaya and oats add fibre.", "Spoon plain pasteurised yoghurt over oats and freshly cut ripe papaya."],
  ["egg-nasilemak", "Nasi lemak with egg and cucumber", "Rice gives energy and a fully cooked egg adds protein. Cucumber adds crunch.", "Ask for a hard-boiled egg and extra washed cucumber. Take sambal separately if it bothers you."],
  ["corn-toast", "Jagung, peanut toast and milk", "Corn and wholemeal bread add fibre. Milk supplies calcium.", "Boil a small cob of corn. Pair it with peanut butter toast and pasteurised milk."],
  ["tofu-bubur", "Bubur nasi with tauhu and carrot", "Tofu adds protein to a soft rice breakfast, and carrot adds beta-carotene.", "Heat the porridge with diced tofu and carrot until steaming, then top with spring onion."],
  ["dhall-toast", "Wholemeal toast with baked beans", "Beans provide iron and fibre, and wholemeal bread makes this a filling breakfast.", "Heat the beans, spoon onto toast and add fresh tomato wedges."],
  ["banana-chap", "Banana peanut chapati roll", "Peanuts add protein and banana provides carbohydrate in a handheld breakfast.", "Spread plain peanut butter on a warm chapati, roll around a banana and serve with pasteurised milk."],
];

const lunch = [
  ["ayam-bayam", "Nasi campur with ayam kunyit and bayam", "Chicken supplies protein and bayam contributes folate. Guava adds vitamin C.", "At a nasi campur stall, pick hot ayam kunyit, rice and two spoonfuls of cooked greens. Finish with guava."],
  ["tilapia-stim", "Ikan tilapia stim, rice and kailan", "Tilapia supplies protein. Kailan adds folate and fibre to the plate.", "Steam tilapia with ginger until cooked through. Serve with rice and cooked kailan."],
  ["tempeh-kacang", "Tempeh, long beans and rice", "Tempeh provides plant protein and iron. An orange helps with iron absorption.", "Choose tempeh and cooked kacang panjang at a mixed-rice stall, with an orange after."],
  ["beef-soup", "Sup daging, rice and cabbage", "Lean beef provides readily absorbed iron for making red blood cells.", "Ask for well-cooked lean beef with vegetables in clear broth. Add rice to make a meal."],
  ["dhal-rice", "Pumpkin dhal, rice and sawi", "Lentils contribute folate, fibre and protein. Pumpkin adds beta-carotene.", "Simmer lentils with pumpkin. Serve over rice with cooked greens and a squeeze of limau."],
  ["chicken-rice", "Nasi ayam with choy sum", "Chicken adds protein and choy sum adds folate to a familiar takeaway meal.", "Choose freshly cooked chicken, a side of hot greens and plain water."],
  ["egg-kurma", "Telur kurma, rice and bendi", "Egg contributes protein and choline. Okra adds fibre.", "Use hard-boiled eggs in a mild kurma and serve with rice and steamed okra."],
  ["ayam-halia", "Ayam halia, rice and pak choy", "Chicken provides protein and the leafy greens contribute folate.", "Choose hot ginger chicken with cooked pak choy at a mixed-rice stall."],
  ["patin-sup", "Sup ikan tilapia with tomato and rice", "Fish supplies protein and tomato adds vitamin C.", "Simmer tilapia in clear tomato broth until cooked through. Serve with rice and cooked cabbage."],
  ["tauhu-tomato", "Tauhu masak tomato with rice", "Tofu gives this plate protein. Tomato brings vitamin C to a plant-based meal.", "Simmer tofu in tomato sauce. Add cooked long beans and rice."],
  ["daging-kunyit", "Daging kunyit, rice and kailan", "Lean beef adds iron and protein. Kailan supplies fibre.", "Order fully cooked beef strips with turmeric, rice and extra cooked vegetables."],
  ["chickpea-chap", "Chapati with chickpea and bayam curry", "Chickpeas and spinach both contribute folate. Wholemeal chapati adds fibre.", "Order chapati with chickpea curry and a side of cooked bayam. Have guava for dessert."],
  ["chicken-bihun", "Chicken bihun sup with cabbage", "Noodles supply energy and chicken provides protein in a light broth.", "Ask for extra cooked cabbage and shredded chicken, served piping hot."],
  ["telur-sawi", "Telur dadar, nasi and sawi", "Eggs provide choline and protein. Sawi contributes folate.", "Cook the omelette until set throughout. Serve with rice, cooked sawi and an orange."],
];

const dinner = [
  ["tofu-soup", "Sup tauhu, carrot and sawi with rice", "Tofu provides protein and sawi contributes folate. Rice makes the soup a full meal.", "Simmer tofu and vegetables in a light stock. Add rice to the bowl or have it on the side."],
  ["chicken-kentang", "Sup ayam kentang with rice", "Chicken supplies protein. Potato and rice provide energy in a mild broth.", "Simmer chicken until fully cooked with potato, carrot and cabbage. Serve hot."],
  ["egg-tomato", "Tomato egg, rice and choy sum", "Egg supplies protein and choline. Tomato and greens add variety.", "Cook scrambled eggs until set before folding in tomato. Serve with rice and hot greens."],
  ["tempeh-lime", "Tempeh kunyit, rice and kailan", "Tempeh offers plant iron. Limau or guava with the meal helps absorb it.", "Pan-cook tempeh with turmeric and onion. Serve with cooked kailan, rice and limau."],
  ["sardine-rice", "Sardin masak tomato with rice", "Sardines provide omega-3 fats. The soft edible bones add calcium when eaten.", "Heat canned sardines with tomato until steaming. Serve with rice and cooked bendi."],
  ["dhal-keledek", "Sweet potato dhal with chapati", "Lentils provide folate and protein. Sweet potato and wholemeal chapati add fibre.", "Cook sweet potato cubes in dhal until soft. Pair with chapati and cooked cabbage."],
  ["ayam-kurma", "Ayam kurma with rice and bendi", "Chicken provides protein and okra adds fibre to this mild rice dish.", "Simmer chicken until cooked through. Add carrots and serve with cooked okra."],
  ["tauhu-bihun", "Bihun sup tauhu with pak choy", "Tofu provides protein while pak choy adds folate and fibre.", "Warm tofu, noodles and greens together in broth until steaming."],
  ["ayam-tomato", "Ayam masak tomato with rice", "Chicken supplies protein and cooked tomato adds colour and vitamin C.", "Cook chicken fully in a tomato sauce. Serve with rice and long beans."],
  ["telur-bayam", "Bayam omelette, rice and tomato", "Spinach adds folate and egg provides protein and choline.", "Wilt bayam, fold it into beaten egg and cook until set. Add rice and tomato."],
  ["tauhu-kurma", "Tauhu kurma with chapati and bendi", "Tofu supplies protein and okra and wholemeal chapati contribute fibre.", "Simmer tofu in mild kurma and serve with hot okra and a chapati."],
  ["ikan-kembung", "Ikan kembung bakar, rice and bayam", "Ikan kembung supplies protein and omega-3 fats, and bayam adds folate.", "Grill Indian mackerel until cooked through. Ask for cooked greens and sambal on the side."],
  ["kacang-merah", "Red bean tomato stew with rice", "Red beans provide plant protein and fibre. Tomato adds vitamin C.", "Use cooked canned kidney beans, rinse and simmer with tomato. Serve with rice and cabbage."],
  ["ayam-labu", "Chicken and pumpkin soup with rice", "Chicken supplies protein. Pumpkin gives the soup beta-carotene.", "Simmer pieces of chicken with pumpkin and sawi until cooked through. Add rice at the table."],
];

const snack = [
  ["yogurt-banana", "Plain yoghurt and pisang", "Pasteurised yoghurt supplies calcium for bones and teeth. Banana adds fibre.", "Slice a banana into a small bowl of chilled plain yoghurt."],
  ["guava-nuts", "Jambu batu and roasted peanuts", "Guava provides vitamin C and peanuts add protein and energy.", "Wash and slice the guava. Pair with a small handful of unsalted peanuts."],
  ["ubi-milk", "Keledek and a glass of milk", "Sweet potato gives fibre and milk adds calcium and protein.", "Steam the sweet potato until soft. Serve with pasteurised or UHT milk."],
  ["orange-yogurt", "Orange and plain yoghurt", "Orange supplies vitamin C and yoghurt adds calcium.", "Peel the orange and serve beside chilled pasteurised yoghurt."],
  ["corn-soy", "Jagung rebus and soya milk", "Corn adds fibre. Calcium-fortified soya milk provides calcium and protein.", "Boil the corn and choose an unsweetened, calcium-fortified UHT soya drink."],
  ["egg-crackers", "Boiled egg and wholegrain crackers", "Egg provides protein and choline, while crackers add carbohydrate.", "Boil the egg until the yolk is firm and peel just before serving."],
  ["papaya-milk", "Ripe papaya and milk", "Papaya adds fibre and vitamin C. Milk contributes calcium.", "Wash the fruit before cutting and serve with a glass of pasteurised milk."],
];

export const DISHES = Object.fromEntries(Object.entries({ breakfast, lunch, dinner, snack })
  .map(([slot, rows]) => [slot, rows.map(([id, name, why, serve]) => ({ id, name, why, serve, slot }))]));
