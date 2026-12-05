import { getAllProducts, getProductById } from './productService';

const bikeImages = import.meta.glob('../assets/images/*.png', {
    eager: true,
    import: 'default',
    query: '?url',
});

function resolveImageUrl(imagePath) {
    if (!imagePath) {
        return bikeImages['../assets/images/bike01.png'] || '/src/assets/images/bike01.png';
    }
    if (typeof imagePath === 'string' && /^(https?:|data:|blob:|\/assets\/|\/src\/)/i.test(imagePath)) {
        return imagePath;
    }
    const fileName = typeof imagePath === 'string' ? imagePath.split('/').pop() : 'bike01.png';
    const assetKey = `../assets/images/${fileName}`;
    return bikeImages[assetKey] || bikeImages['../assets/images/bike01.png'] || `/src/assets/images/${fileName}`;
}

function withImage(bike) {
    if (!bike) return bike;

    const image = resolveImageUrl(bike.image);
    const images = Array.isArray(bike.images)
        ? bike.images.map((img) => resolveImageUrl(img))
        : undefined;

    return {
        ...bike,
        image,
        ...(images ? { images } : {}),
    };
}

function getNumericId(id) {
    const match = String(id || '').match(/\d+/);
    return match ? Number(match[0]) : 0;
}

export async function loadBikes() {
    return (await getAllProducts()).map(withImage);
}

export async function getBikeById(id) {
    const bike = await getProductById(id);
    return bike ? withImage(bike) : null;
}

export async function getProductDetail(id) {
    const allBikes = await loadBikes();
    const product = allBikes.find((item) => String(item.id) === String(id));
    if (!product) {
        throw new Error('Không tìm thấy thông tin sản phẩm.');
    }

    const currentCategories = Array.isArray(product.category) ? product.category : [product.category];
    const sameCategory = allBikes.filter((item) => {
        if (String(item.id) === String(product.id)) return false;
        const itemCats = Array.isArray(item.category) ? item.category : [item.category];
        return itemCats.some((cat) => currentCategories.includes(cat));
    });

    const otherBikes = allBikes.filter(
        (item) =>
            String(item.id) !== String(product.id) &&
            !sameCategory.some((sc) => String(sc.id) === String(item.id))
    );

    return {
        product,
        related: [...sameCategory, ...otherBikes].slice(0, 12),
    };
}

export async function queryProducts({
                                        category = 'Tất cả',
                                        keyword = '',
                                        brands = [],
                                        colors = [],
                                        frameSizes = [],
                                        priceRange = 'all',
                                        onlyDiscount = false,
                                        sortBy = 'newest',
                                        page = 1,
                                        limit = 8,
                                    } = {}) {
    const allProducts = await loadBikes();

    const availableBrands = Array.from(
        new Set(allProducts.map((item) => item.brand).filter(Boolean))
    );

    const colorSet = new Set();
    allProducts.forEach((item) => {
        if (Array.isArray(item.colors)) {
            item.colors.forEach((c) => typeof c === 'string' && c.trim() && colorSet.add(c.trim()));
        } else if (typeof item.color === 'string' && item.color.trim()) {
            colorSet.add(item.color.trim());
        }
    });
    const availableColors = Array.from(colorSet);

    let result = [...allProducts];
    const kw = keyword.toLowerCase().trim();
    const isHomePage = category === 'Tất cả' && !kw;

    if (kw) {
        result = result.filter(
            (b) =>
                b.name?.toLowerCase().includes(kw) ||
                b.brand?.toLowerCase().includes(kw) ||
                b.category?.toLowerCase().includes(kw)
        );
    } else if (Array.isArray(category)) {
        result = result.filter((b) => category.includes(b.category));
    } else if (!isHomePage) {
        result = result.filter((b) => b.category === category);
    }

    if (!isHomePage && !kw) {
        if (brands.length > 0) {
            result = result.filter((b) => b.brand && brands.includes(b.brand));
        }
        if (colors.length > 0) {
            result = result.filter((b) => {
                const bikeColors = Array.isArray(b.colors) ? b.colors : b.color ? [b.color] : [];
                return colors.some((c) => bikeColors.includes(c));
            });
        }
        if (frameSizes.length > 0) {
            result = result.filter((b) => {
                const sizes = Array.isArray(b.frameSize) ? b.frameSize : [b.frameSize];
                return frameSizes.some((s) => sizes.includes(s));
            });
        }
        if (priceRange !== 'all') {
            result = result.filter((b) => {
                const price = b.price || 0;
                if (priceRange === 'under-500k') return price < 500000;
                if (priceRange === '500k-5m') return price >= 500000 && price <= 5000000;
                if (priceRange === '5m-20m') return price > 5000000 && price <= 20000000;
                if (priceRange === '20m-50m') return price > 20000000 && price <= 50000000;
                if (priceRange === 'over-50m') return price > 50000000;
                return true;
            });
        }
        if (onlyDiscount) {
            result = result.filter((b) => b.discount || (b.originalPrice && b.originalPrice > b.price));
        }
    }

    if (!isHomePage) {
        result.sort((a, b) => {
            if (sortBy === 'newest') {
                if (a.createdAt || b.createdAt) {
                    const diff =
                        (b.createdAt ? new Date(b.createdAt).getTime() : 0) -
                        (a.createdAt ? new Date(a.createdAt).getTime() : 0);
                    if (diff !== 0) return diff;
                }
                const newDiff = Number(Boolean(b.isNew)) - Number(Boolean(a.isNew));
                if (newDiff !== 0) return newDiff;
                return getNumericId(b.id) - getNumericId(a.id);
            }
            if (sortBy === 'best-selling') {
                const soldDiff = (b.soldCount ?? 0) - (a.soldCount ?? 0);
                return soldDiff !== 0 ? soldDiff : String(a.id).localeCompare(String(b.id));
            }
            if (sortBy === 'price-asc') return (a.price || 0) - (b.price || 0);
            if (sortBy === 'price-desc') return (b.price || 0) - (a.price || 0);
            return 0;
        });
    }

    const total = result.length;
    const totalPages = Math.ceil(total / limit);
    const startIndex = (page - 1) * limit;
    const items = result.slice(startIndex, startIndex + limit);

    return {
        items,
        total,
        totalPages,
        availableBrands,
        availableColors,
    };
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