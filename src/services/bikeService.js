import { getAllProducts, getProductById } from './productService';

const bikeImages = import.meta.glob('../assets/images/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
});

function withImage(bike) {
  if (!bike) return bike;

  if (typeof bike.image === 'string' && /^(https?:|data:|blob:|\/assets\/|\/src\/)/i.test(bike.image)) {
    return bike;
  }

  const fileName = typeof bike.image === 'string' ? bike.image.split('/').pop() : 'bike01.png';
  const imagePath = `../assets/images/${fileName}`;
  const resolvedImage = bikeImages[imagePath];

  const image = resolvedImage || bikeImages['../assets/images/bike01.png'] || `/src/assets/images/${fileName}`;

  return { ...bike, image };
}

export async function loadBikes() {
  return (await getAllProducts()).map(withImage);
}

export async function getBikeById(id) {
  const bike = await getProductById(id);
  return bike ? withImage(bike) : null;
}

export async function getBikeCategories() {
  const bikes = await loadBikes();
  return [...new Set(bikes.map((bike) => bike.category))];
}

export async function getBikesByCategory(category) {
  const bikes = await loadBikes();
  return bikes.filter((bike) => bike.category === category);
}

export async function getBikesGroupedByCategory() {
  return (await loadBikes()).reduce((groups, bike) => {
    if (!groups[bike.category]) groups[bike.category] = [];
    groups[bike.category].push(bike);
    return groups;
  }, {});
}
