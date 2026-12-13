const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { exportDemoProducts } = require('../seed');
const { currencyForRegion } = require('../utils/regions');
const { localDemoPurchasesEnabled } = require('../utils/catalog');
const { polishListingUpdates } = require('./polishShowcaseDetails');

const polishExamples = {
  'demo-macbook-air-m2': {
    seller: 'Kuba W.',
    description: 'MacBook Air M2, 8 GB RAM i 256 GB SSD. Laptop ma drobny ślad na pokrywie, sprawną klawiaturę i ładowarkę w zestawie. Odbiór we Wrocławiu.',
  },
  'demo-sony-headphones': {
    seller: 'Ola R.',
    description: 'Sony WH-1000XM5 z etui i przewodem USB-C. Nauszniki są czyste, a zawiasy bez luzu. Odbiór w Gdańsku lub wysyłka.',
  },
  'demo-ps5-slim': {
    seller: 'Marek K.',
    description: 'PlayStation 5 Slim z napędem, jednym DualSense i kompletem kabli. Konsola ma niewielkie ślady na obudowie. Odbiór w Lublinie.',
  },
  'demo-switch-oled': {
    seller: 'Piksel i Półka',
    description: 'Nintendo Switch OLED w białej wersji. W zestawie są stacja dokująca, dwa Joy-Cony i przewód HDMI. Magazyn w Katowicach.',
  },
  'demo-monitor-lg': {
    seller: 'Ania P.',
    description: 'LG UltraGear 27 cali, 144 Hz, z podstawą i zasilaczem. Obudowa ma drobną rysę przy podstawie. Odbiór osobisty w Łodzi.',
  },
  'demo-pl-keychron': {
    seller: 'Klawisze na Półce',
    description: 'Keychron K8 Pro RGB w układzie TKL. Nowa klawiatura z kablem USB-C i narzędziem do zdejmowania nasadek. Magazyn w Poznaniu.',
  },
};

const watchPhoto = 'https://api.samsungmobilepress.com/file/23AEF74CB3AA66F5072989CD001EF8512B7957B805D6E857169278AD6835EA3B513C4328B1130BE73234A59EEF239FF1C10CDB64C333C168C1A8B37D4D90E9C6F06E695F873A083A3A91DB273023AD9B76F4E1EF0547E691EF581A5AC601FB9AEDD459DB6E46FBE61335DB37C496DF968473DC2014FBE36D8D0D29E3F066A28E60AAE1261F217202A8D2D9154FC25F6C';

const polishListingPhotos = {
  canon: 'https://s7d1.scene7.com/is/image/canon/R10_Overview_Image2-2x',
  fuji: 'https://a2-us.storyblok.com/f/1019777/800x800/20bd710ce8/x-s20_front_800x800.png/m/800x600',
  ipad: 'https://www.apple.com/newsroom/images/2024/05/apple-unveils-stunning-new-ipad-pro-with-m4-chip-and-apple-pencil-pro/article/Apple-iPad-Pro-Ultra-Retina-XDR-display-2-up-240507_inline.jpg.large.jpg',
  lg: 'https://www.lg.com/content/dam/channel/wcms/pl/images/monitory/27gn800-b_aeu_eepl_pl_c/gallery/DZ-1v.jpg?w=800',
  deck: 'https://cdn.akamai.steamstatic.com/steamdeck/images/oled/oled_deck_top.png',
  keys: 'https://resource.logitech.com/w_640,c_limit,q_auto,f_auto,dpr_1.0/d_transparent.gif/content/dam/logitech/en/products/keyboards/mx-keys-mini/gallery/us/mx-keys-mini-3q-tilted-graphite-us.png',
  xbox: 'https://cms-assets.xboxservices.com/assets/bf/b0/bfb06f23-4c87-4c58-b4d9-ed25d3a739b9.png?n=389964_Hero-Gallery-0_A1_857x676.png',
  mac: 'https://www.apple.com/newsroom/images/product/mac/standard/Apple-WWDC22-MacBook-Air-hero-220606_big.jpg.large.jpg',
  tuf: 'https://dlcdnwebimgs.asus.com/gain/4cc342ab-c4fa-42a9-8619-a340f6119bec/w800',
  ipad10: 'https://www.apple.com/newsroom/images/product/ipad/standard/Apple-iPad-10th-gen-blue-2up-221018_big.jpg.large.jpg',
  airpodsMax: 'https://www.apple.com/newsroom/images/product/airpods/standard/apple_airpods-max_color-black_12082020_carousel.jpg.large.jpg',
  dell: 'https://i.dell.com/is/image/DellContent/content/dam/ss2/product-images/dell-client-products/peripherals/monitors/u-series/u2723qe/spi/ng/monitor-u2723qe-relsize-500-ng.psd?fmt=jpg&hei=368&wid=500',
};

const polishListingSpecs = {
  tuf: {
    processor: 'AMD Ryzen 7 7735HS',
    ram: '16 GB DDR5',
    gpu: 'NVIDIA GeForce RTX 4060 Laptop 8 GB',
    storage: '512 GB SSD',
    screen: '15.6″',
    displayType: 'IPS',
    resolution: '1920 × 1080',
    refreshRate: '144 Hz',
    connectivity: 'USB-C / HDMI / RJ-45',
    wifi: 'Wi-Fi 6',
  },
  ipad10: {
    color: 'Blue',
    storage: '64 GB',
    os: 'iPadOS',
    processor: 'Apple A14 Bionic',
    screen: '10.9″',
    displayType: 'Liquid Retina IPS',
    resolution: '2360 × 1640',
    connectivity: 'USB-C',
    wifi: 'Wi-Fi 6',
    bluetooth: '5.2',
  },
  airpodsMax: {
    color: 'Space Gray',
    audioType: 'Słuchawki nauszne',
    connectivity: 'Bluetooth',
    bluetooth: '5.0',
    battery: 'do 20 h',
    charging: 'Lightning',
    features: 'ANC / Tryb kontaktu',
  },
  dell: {
    screen: '27″',
    displayType: 'IPS Black',
    resolution: '3840 × 2160',
    refreshRate: '60 Hz',
    connectivity: 'USB-C / HDMI / DisplayPort / RJ-45',
  },
};

const polishRehearsal = [
  {
    source: 'demo-iphone-15', id: 'demo-pl-iphone-15-new-blue', condition: 'new',
    title: 'Apple iPhone 15 128 GB Blue', price: 2299, location: 'Warszawa', seller: 'Punkt Mobilny',
    description: 'Niebieski iPhone 15 z pamięcią 128 GB, w oryginalnym opakowaniu z przewodem USB-C. Odbiór w Warszawie lub wysyłka krajowa.',
    images: ['https://www.apple.com/newsroom/images/2023/09/apple-debuts-iphone-15-and-iphone-15-plus/article/Apple-iPhone-15-lineup-design-230912_big.jpg.large.jpg'],
  },
  {
    source: 'demo-sony-headphones', id: 'demo-pl-sony-xm5-new', condition: 'new',
    title: 'Sony WH-1000XM5 Black', price: 1099, location: 'Gdańsk', seller: 'Strefa Dźwięku',
    description: 'Czarne słuchawki bezprzewodowe z aktywną redukcją hałasu. W opakowaniu etui, przewód audio oraz przewód do ładowania.',
    images: ['https://helpguide.sony.net/mdr/wh1000xm5/v1/en/contents/image/Top_image_WH-1000XM5.png'],
  },
  {
    source: 'demo-pl-galaxy-watch', id: 'demo-pl-watch6-new', condition: 'new',
    title: 'Samsung Galaxy Watch6 44 mm Silver', price: 649, location: 'Kraków', seller: 'Punkt Mobilny',
    description: 'Srebrny Galaxy Watch6 w wersji 44 mm Bluetooth. W pudełku pasek i ładowarka magnetyczna. Dostępny odbiór lub wysyłka.',
    images: [watchPhoto],
  },
  {
    source: 'demo-switch-oled', id: 'demo-pl-switch-oled-used', condition: 'used',
    title: 'Nintendo Switch OLED White', price: 899, location: 'Katowice', seller: 'Piotr L.',
    description: 'Biały Switch OLED ze stacją dokującą, Joy-Conami i zasilaczem. Drobne ślady na obudowie stacji. Można sprawdzić konsolę przy odbiorze.',
  },
  {
    source: 'demo-logitech-mx', id: 'demo-pl-logitech-mx-used', condition: 'used',
    title: 'Logitech MX Master 3S', price: 239, location: 'Wrocław', seller: 'Nina S.',
    description: 'Mysz w kolorze grafitowym z lekkim przetarciem pod kciukiem. Przyciski i rolka działają. W zestawie przewód USB-C.',
  },
  {
    source: 'demo-pl-keychron', id: 'demo-pl-keychron-used', condition: 'used',
    title: 'Keychron K8 Pro RGB', price: 279, location: 'Poznań', seller: 'Tomek B.',
    description: 'Klawiatura TKL ze sprawnym podświetleniem i połączeniem Bluetooth. Lekko starte klawisze po lewej stronie. Przewód USB-C w zestawie.',
  },
  {
    source: 'demo-pl-thinkpad', id: 'demo-pl-thinkpad-rehearsal', condition: 'used',
    title: 'Lenovo ThinkPad X1 Carbon Gen 11', price: 2299, location: 'Łódź', seller: 'Karolina M.',
    description: 'ThinkPad X1 Carbon 11. generacji z zasilaczem USB-C. Drobne rysy na pokrywie. Przed zakupem można uruchomić sprzęt przy odbiorze.',
    images: ['https://p1-ofp.static.pub/ShareResource/na/products/thinkpad/560x450/lenovo-thinkpad-x1-carbon-gen-11-2023.png?height=584&width=584'],
  },
  {
    source: 'demo-pl-galaxy-watch', id: 'demo-pl-watch6-used-silver', condition: 'used',
    title: 'Samsung Galaxy Watch6 44 mm Silver', price: 369, location: 'Gdynia', seller: 'Michał D.',
    description: 'Srebrny zegarek 44 mm Bluetooth. Pasek ma ślady noszenia, a na ramce jest drobna rysa. W zestawie ładowarka magnetyczna.',
    images: [watchPhoto],
  },
  {
    source: 'demo-ua-canon-r10', id: 'demo-pl-canon-r10-new', condition: 'new',
    title: 'Canon EOS R10 + RF-S 18–45 mm', price: 3199, location: 'Warszawa', seller: 'Kadr i Sprzęt',
    description: 'Zestaw z obiektywem RF-S 18–45 mm, akumulatorem, ładowarką i paskiem. Dobry start do fotografii i nagrywania w domu.',
    images: [polishListingPhotos.canon],
  },
  {
    source: 'demo-eu-ipad-pro', id: 'demo-pl-ipad-pro-m4-new', condition: 'new',
    title: 'Apple iPad Pro M4 11″ 256 GB', price: 3699, location: 'Wrocław', seller: 'Mobilna Półka',
    description: 'iPad Pro 11 cali, wersja Wi-Fi z pamięcią 256 GB. W pudełku przewód USB-C. Możliwa wysyłka krajowa i odbiór we Wrocławiu.',
    images: [polishListingPhotos.ipad],
  },
  {
    source: 'demo-eu-steam-deck', id: 'demo-pl-steam-deck-new', condition: 'new',
    title: 'Steam Deck OLED 512 GB', price: 2499, location: 'Katowice', seller: 'Piksel i Półka',
    description: 'Steam Deck OLED z dyskiem 512 GB, fabrycznym futerałem i zasilaczem. Wersja z matową obudową i ekranem OLED.',
    images: [polishListingPhotos.deck],
  },
  {
    source: 'demo-eu-fuji-xs20', id: 'demo-pl-fuji-xs20-new', condition: 'new',
    title: 'Fujifilm X-S20 Body', price: 5199, location: 'Gdańsk', seller: 'Kadr i Sprzęt',
    description: 'Korpus Fujifilm X-S20 z paskiem i akumulatorem. Komplet fabryczny bez obiektywu. Można dobrać obiektyw z mocowaniem Fujifilm X.',
    images: [polishListingPhotos.fuji],
  },
  {
    source: 'demo-monitor-lg', id: 'demo-pl-lg-27gn800-new', condition: 'new',
    title: 'LG UltraGear 27GN800-B 27″ 144 Hz', price: 899, location: 'Łódź', seller: 'Ekran Studio',
    description: 'Monitor 27 cali z panelem IPS, rozdzielczością 2560 × 1440 i odświeżaniem 144 Hz. Z podstawą i zasilaczem.',
    images: [polishListingPhotos.lg],
  },
  {
    source: 'demo-eu-mx-keys', id: 'demo-pl-mx-keys-mini-new', condition: 'new',
    title: 'Logitech MX Keys Mini Graphite US', price: 379, location: 'Poznań', seller: 'Klawisze na Półce',
    description: 'Grafitowa klawiatura z podświetleniem i układem US. Łączy się przez Bluetooth, przewód USB-C jest w zestawie.',
    images: [polishListingPhotos.keys],
  },
  {
    source: 'demo-ua-xbox-series-s', id: 'demo-pl-xbox-series-s-used', condition: 'used',
    title: 'Xbox Series S 512 GB Robot White', price: 699, location: 'Lublin', seller: 'Paweł T.',
    description: 'Konsola z kontrolerem i przewodami. Drobne ślady na obudowie. Można sprawdzić uruchamianie i sparowanie pada przy odbiorze.',
    images: [polishListingPhotos.xbox],
  },
  {
    source: 'demo-macbook-air-m2', id: 'demo-pl-macbook-air-m2-used-midnight', condition: 'used',
    title: 'MacBook Air M2 13″ 8/256 GB Midnight', price: 2199, location: 'Kraków', seller: 'Zofia M.',
    description: 'Granatowy MacBook Air z zasilaczem i przewodem MagSafe. Drobne ślady przy portach, ekran bez pęknięć. Można sprawdzić przy odbiorze.',
    images: [polishListingPhotos.mac],
  },
  {
    source: 'demo-eu-steam-deck', id: 'demo-pl-steam-deck-used', condition: 'used',
    title: 'Steam Deck OLED 512 GB', price: 1899, location: 'Szczecin', seller: 'Iga K.',
    description: 'Konsola z futerałem i zasilaczem. Obudowa z drobnymi śladami użytkowania. Można sprawdzić przyciski i ekran przy odbiorze.',
    images: [polishListingPhotos.deck],
  },
  {
    source: 'demo-eu-ipad-pro', id: 'demo-pl-ipad-pro-m4-used', condition: 'used',
    title: 'Apple iPad Pro M4 11″ 256 GB', price: 2899, location: 'Gdynia', seller: 'Marta N.',
    description: 'iPad Pro Wi-Fi z etui i przewodem USB-C. Drobne otarcie na ramce. Przy odbiorze można sprawdzić dotyk, ekran i ładowanie.',
    images: [polishListingPhotos.ipad],
  },
  {
    source: 'demo-ua-canon-r10', id: 'demo-pl-canon-r10-used', condition: 'used',
    title: 'Canon EOS R10 + RF-S 18–45 mm', price: 2499, location: 'Białystok', seller: 'Adam R.',
    description: 'Aparat z obiektywem, dekielkami, ładowarką i paskiem. Niewielkie przetarcie przy mocowaniu paska. Możliwa próbna fotografia przy odbiorze.',
    images: [polishListingPhotos.canon],
  },
  {
    source: 'demo-eu-fuji-xs20', id: 'demo-pl-fuji-xs20-used', condition: 'used',
    title: 'Fujifilm X-S20 Body', price: 3949, location: 'Rzeszów', seller: 'Julia W.',
    description: 'Korpus z akumulatorem i paskiem. Na spodzie ślady po stopce statywu. Można sprawdzić ustawianie ostrości z własnym obiektywem.',
    images: [polishListingPhotos.fuji],
  },
  {
    source: 'demo-ua-asus-tuf', id: 'demo-pl-asus-tuf-a15-new', condition: 'new',
    title: 'ASUS TUF Gaming A15 FA507NV · RTX 4060', price: 3399, location: 'Katowice', seller: 'Piksel i Półka',
    description: 'Ryzen 7 7735HS, RTX 4060, 16 GB DDR5 i SSD 512 GB. Ekran 15,6 cala 144 Hz. Fabryczny zestaw z zasilaczem.',
    images: [polishListingPhotos.tuf],
    specs: polishListingSpecs.tuf,
  },
  {
    source: 'demo-ua-ipad-10', id: 'demo-pl-ipad-10-blue-new', condition: 'new',
    title: 'Apple iPad 10 64 GB Wi-Fi Blue', price: 1299, location: 'Warszawa', seller: 'Mobilna Półka',
    description: 'Niebieski iPad 10. generacji z pamięcią 64 GB i Wi-Fi. W pudełku przewód USB-C. Dostępny odbiór lub wysyłka krajowa.',
    images: [polishListingPhotos.ipad10],
    specs: polishListingSpecs.ipad10,
  },
  {
    source: 'demo-eu-dell-monitor', id: 'demo-pl-dell-u2723qe-new', condition: 'new',
    title: 'Dell UltraSharp U2723QE 27″ 4K', price: 1649, location: 'Wrocław', seller: 'Ekran Studio',
    description: 'Monitor 27 cali 4K z panelem IPS Black i koncentratorem USB-C. W zestawie podstawa i przewody. Do pracy z laptopem i komputerem.',
    images: [polishListingPhotos.dell],
    specs: polishListingSpecs.dell,
  },
  {
    source: 'demo-ua-airpods-max', id: 'demo-pl-airpods-max-lightning-new', condition: 'new',
    title: 'Apple AirPods Max Space Gray · Lightning', price: 1999, location: 'Gdańsk', seller: 'Strefa Dźwięku',
    description: 'AirPods Max pierwszej generacji w kolorze Space Gray. Wersja ze złączem Lightning i etui Smart Case w fabrycznym zestawie.',
    images: [polishListingPhotos.airpodsMax],
    specs: polishListingSpecs.airpodsMax,
  },
  {
    source: 'demo-ua-asus-tuf', id: 'demo-pl-asus-tuf-a15-used', condition: 'used',
    title: 'ASUS TUF Gaming A15 FA507NV · RTX 4060', price: 2499, location: 'Łódź', seller: 'Damian P.',
    description: 'Laptop z 16 GB RAM, SSD 512 GB i oryginalnym zasilaczem. Drobne ślady na pokrywie. Przy odbiorze można uruchomić sprzęt i sprawdzić klawiaturę.',
    images: [polishListingPhotos.tuf],
    specs: polishListingSpecs.tuf,
  },
  {
    source: 'demo-ua-ipad-10', id: 'demo-pl-ipad-10-blue-used', condition: 'used',
    title: 'Apple iPad 10 64 GB Wi-Fi Blue', price: 859, location: 'Poznań', seller: 'Alicja K.',
    description: 'Niebieski iPad 64 GB z przewodem USB-C i prostym etui. Na ramce drobna rysa. Dotyk i ładowanie można sprawdzić przed odbiorem.',
    images: [polishListingPhotos.ipad10],
    specs: polishListingSpecs.ipad10,
  },
  {
    source: 'demo-eu-dell-monitor', id: 'demo-pl-dell-u2723qe-used', condition: 'used',
    title: 'Dell UltraSharp U2723QE 27″ 4K', price: 1099, location: 'Szczecin', seller: 'Mateusz B.',
    description: 'Monitor z podstawą i przewodem USB-C. Na podstawie ślady użytkowania. Przy odbiorze można sprawdzić ekran i koncentrator USB.',
    images: [polishListingPhotos.dell],
    specs: polishListingSpecs.dell,
  },
  {
    source: 'demo-ua-airpods-max', id: 'demo-pl-airpods-max-lightning-used', condition: 'used',
    title: 'Apple AirPods Max Space Gray · Lightning', price: 1399, location: 'Kraków', seller: 'Joanna S.',
    description: 'Słuchawki ze śladami użytkowania na nausznikach. W zestawie Smart Case i przewód Lightning. Można sprawdzić parowanie i redukcję hałasu.',
    images: [polishListingPhotos.airpodsMax],
    specs: polishListingSpecs.airpodsMax,
  },
];

function showcaseProducts({ includePolishRehearsal = false } = {}) {
  const catalog = exportDemoProducts();
  const old = new Set(['demo-iphone-15','demo-galaxy-s23','demo-ua-iphone-14','demo-eu-pixel-8']);
  const selected = [];
  for (const region of ['pl','ua','eu']) for (const category of ['Smartfony','Laptopy','Tablety','Gaming','Audio','Monitory','Foto','Akcesoria']) {
    const choices = catalog.filter(item=>item.region===region && item.category===category).sort((a,b)=>Number(b.condition==='new')-Number(a.condition==='new') || a.id.localeCompare(b.id));
    const item = choices.find(value=>!old.has(value.id));
    if (item) selected.push(item);
  }
  const additionalPolishExamples = [
    'demo-iphone-15-used-blue', 'demo-iphone-15-used-black', 'demo-macbook-air-m2',
    'demo-sony-headphones', 'demo-ps5-slim', 'demo-switch-oled', 'demo-monitor-lg', 'demo-pl-keychron',
  ];
  for (const id of additionalPolishExamples) {
    const item=catalog.find(value=>value.id===id); if(item && !selected.some(value=>value.id===id)) selected.push(item);
  }
  for (const region of ['ua','eu']) {
    if (!selected.some(item=>item.region===region && item.category==='Smartfony' && item.condition==='new')) {
      for (const phone of catalog.filter(item=>item.category==='Smartfony' && item.condition==='new').slice(0,2)) {
        selected.push({...phone,id:`demo-${region}-new-${phone.id.replace(/^demo-/,'')}`,region,currency:currencyForRegion(region),price:region==='ua'?Math.round(phone.price*10):Math.round(phone.price/4),location:region==='ua'?'Київ':'Berlin, DE'});
      }
    }
  }
  const rehearsalById = new Map();
  if (includePolishRehearsal) {
    for (const { source, ...listing } of polishRehearsal) {
      const model = catalog.find(item => item.id === source);
      if (!model) throw new Error('SHOWCASE_MODEL_NOT_FOUND: ' + source);
      rehearsalById.set(listing.id, listing);
      selected.push({
        ...model, ...listing, region: 'pl', currency: currencyForRegion('pl'),
        priceCents: Math.round(listing.price * 100),
      });
    }
  }
  return selected.map(item => {
    const example = rehearsalById.get(item.id) || (item.region === 'pl' ? polishExamples[item.id] : undefined);
    const update = item.region === 'pl' ? polishListingUpdates[item.id] : undefined;
    const price = update?.price ?? item.price;
    return {
      ...item, ...update, price, priceCents: Math.round(price * 100), id:item.id.replace(/^demo-/,'demo-showcase-'), images:(update?.images || item.images).map(image=>image.replace('photo-1695048133142-1a20484d2569','photo-1511707171634-5f897ff02aa9')),
      seller: example?.seller || `NaShary DEMO · ${item.region.toUpperCase()} ${item.condition === 'new' ? 'Store' : 'Seller'}`,
      description: update?.description || example?.description || 'DEMO · Демонстраційний товар NaShary. Ціна, залишок і стан тестові. Фото ілюстративне. Товар не продається. / Produkt demonstracyjny, nie na sprzedaż. / Demo listing, not for sale.',
      stock:item.condition==='new'?3:1, warranty:'none', inspection:{}, deviceDetails:{},
      sellerType:item.condition==='new'?'store':'private', negotiable:false,
      supplyDetails:{ sku:'SHOWCASE-'+item.id.replace(/^demo-/,''), availability:'in_stock',
      deliveryTerms:'DEMO — не є пропозицією доставки. / Not a delivery offer.',
      warrantyTerms:'DEMO — не є умовами гарантії. / Not warranty terms.',
      returnTerms:'DEMO — товар не продається. / Not for sale.' },
    };
  });
}

async function populateShowcase(db, { ownerUsername, polandOnly = false, refreshExisting = false } = {}) {
  if (refreshExisting && !polandOnly) throw new Error('POLISH_SHOWCASE_REQUIRED');
  if (polandOnly && !ownerUsername) throw new Error('EXISTING_OWNER_REQUIRED');
  const products = showcaseProducts({ includePolishRehearsal: polandOnly || localDemoPurchasesEnabled(db.kind) })
    .filter((product) => !polandOnly || product.region === 'pl');
  const markets = new Set(products.map((product) => product.region));
  const credentials=[]; let inserted=0, skipped=0, updated=0;
  await db.transaction(async()=>{
    const owners=new Map();
    const owner=ownerUsername ? await db.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE AND role='admin' AND accountStatus='active'").get(ownerUsername) : null;
    if(ownerUsername && !owner) throw new Error('SHOWCASE_OWNER_NOT_FOUND');
    for (const region of markets) for (const type of ['store','private']) {
      const id=`demo-showcase-user-${region}-${type}`, username=`demo.${region}.${type}`;
      if(owner) { owners.set(`${region}:${type}`,owner.id); continue; }
      const existing=await db.prepare('SELECT id,username,role FROM users WHERE id=? OR username=? COLLATE NOCASE').all(id,username);
      if (existing.some(user=>user.id!==id || user.username!==username || user.role!=='user')) throw new Error('SHOWCASE_ACCOUNT_CONFLICT');
      if (!existing.length) {
        const password=crypto.randomBytes(24).toString('base64url');
        const hash=await bcrypt.hash(password,12);
        await db.prepare("INSERT INTO users (id,username,password,role,displayName,createdAt) VALUES (?,?,?,'user',?,?)").run(id,username,hash,`NaShary DEMO · ${region.toUpperCase()} ${type==='store'?'Store':'Seller'}`,Date.now());
        credentials.push({username,password,role:'user',purpose:'NaShary demo seller'});
      }
      owners.set(`${region}:${type}`,id);
    }
    const refresh = refreshExisting ? db.prepare(`UPDATE products
      SET title=@title, description=@description, price=@price, priceCents=@priceCents, images=@images, specs=@specs
      WHERE id=@id AND region='pl' AND condition=@condition`) : null;
    for (const product of products) {
      const existing = await db.prepare('SELECT region, condition, status, moderationStatus FROM products WHERE id=?').get(product.id);
      if (existing) {
        if (polandOnly && (existing.region !== product.region || existing.condition !== product.condition ||
            existing.status !== 'active' || existing.moderationStatus === 'hidden')) {
          throw new Error('SHOWCASE_LISTING_CONFLICT: ' + product.id);
        }
        if (refresh) {
          const result = await refresh.run({
            id: product.id, condition: product.condition, title: product.title, description: product.description,
            price: product.price, priceCents: product.priceCents,
            images: JSON.stringify(product.images), specs: JSON.stringify(product.specs || {}),
          });
          if (result.changes !== 1) throw new Error('SHOWCASE_REFRESH_CONFLICT: ' + product.id);
          updated++;
        } else skipped++;
        continue;
      }
      if (refresh) throw new Error('SHOWCASE_LISTING_NOT_FOUND: ' + product.id);
      const sellerId=owners.get(`${product.region}:${product.sellerType}`);
      const result=await db.prepare(`INSERT OR IGNORE INTO products (id,title,description,price,priceCents,images,specs,category,location,condition,brand,model,stock,seller,sellerType,delivery,warranty,negotiable,status,urgent,inspection,deviceDetails,supplyDetails,region,currency,createdBy,createdAt) VALUES (@id,@title,@description,@price,@priceCents,@images,@specs,@category,@location,@condition,@brand,@model,@stock,@seller,@sellerType,@delivery,'none',0,'active',0,'{}','{}',@supplyDetails,@region,@currency,@sellerId,@createdAt)`).run({
        id:product.id,title:product.title,description:product.description,price:product.price,priceCents:Math.round(product.price*100),
        images:JSON.stringify(product.images),specs:JSON.stringify(product.specs || {}),category:product.category,location:product.location,
        condition:product.condition,brand:product.brand,model:product.model,stock:product.stock,seller:product.seller,sellerType:product.sellerType,delivery:product.delivery,
        supplyDetails:JSON.stringify(product.supplyDetails),region:product.region,currency:product.currency,sellerId,createdAt:Date.now(),
      });
      inserted+=result.changes;
    }
  }).immediate();
  return {inserted,skipped,credentials,...(refreshExisting ? { updated } : {})};
}
module.exports={showcaseProducts,populateShowcase};
