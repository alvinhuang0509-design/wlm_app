function svgDataUri(label, background = '#E8F5E9') {
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">
  <rect width="256" height="256" rx="48" fill="${background}"/>
  <text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle"
        font-size="84" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Noto Sans SC,Arial"
        fill="#111813">${label}</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function getFiberCatalog() {
  return {
    defaultCategory: '水果',
    categories: {
      水果: {
        featured: [
          {
            name: '梨子',
            fiber: '3.1g / 100g',
            coverBg: '#E8F5E9',
            image: svgDataUri('梨', '#E8F5E9'),
            alt: 'Pear',
            favorite: true,
          },
          {
            name: '苹果',
            fiber: '2.4g / 100g',
            coverBg: '#FFF3E0',
            image: svgDataUri('苹', '#FFF3E0'),
            alt: 'Apple',
            favorite: false,
          },
        ],
        more: [
          { name: '牛油果', fiber: '6.7g / 100g', coverBg: '#E8FDF0', image: svgDataUri('牛', '#E8FDF0'), alt: 'Avocado' },
          { name: '蓝莓', fiber: '2.4g / 100g', coverBg: '#F3E5F5', image: svgDataUri('蓝', '#F3E5F5'), alt: 'Blueberries' },
          { name: '草莓', fiber: '2.0g / 100g', coverBg: '#FFEBEE', image: svgDataUri('草', '#FFEBEE'), alt: 'Strawberry' },
          { name: '香蕉', fiber: '2.6g / 100g', coverBg: '#FFFDE7', image: svgDataUri('香', '#FFFDE7'), alt: 'Banana' },
        ],
      },
      蔬菜: {
        featured: [
          {
            name: '西兰花',
            fiber: '2.6g / 100g',
            coverBg: '#E1F5FE',
            image: svgDataUri('西', '#E1F5FE'),
            alt: 'Broccoli',
            favorite: false,
          },
        ],
        more: [
          { name: '胡萝卜', fiber: '2.8g / 100g', coverBg: '#FFF3E0', image: svgDataUri('胡', '#FFF3E0'), alt: 'Carrot' },
          { name: '菠菜', fiber: '2.2g / 100g', coverBg: '#E8F5E9', image: svgDataUri('菠', '#E8F5E9'), alt: 'Spinach' },
          { name: '芹菜', fiber: '1.6g / 100g', coverBg: '#E8FDF0', image: svgDataUri('芹', '#E8FDF0'), alt: 'Celery' },
          { name: '玉米', fiber: '2.7g / 100g', coverBg: '#FFFDE7', image: svgDataUri('玉', '#FFFDE7'), alt: 'Corn' },
        ],
      },
      谷物: {
        featured: [
          { name: '燕麦', fiber: '10.6g / 100g', coverBg: '#FFFDE7', image: svgDataUri('燕', '#FFFDE7'), alt: 'Oats', favorite: true },
        ],
        more: [
          { name: '糙米', fiber: '3.5g / 100g', coverBg: '#FEF9E7', image: svgDataUri('糙', '#FEF9E7'), alt: 'Brown rice' },
          { name: '全麦', fiber: '6.7g / 100g', coverBg: '#F3E5F5', image: svgDataUri('麦', '#F3E5F5'), alt: 'Whole wheat' },
          { name: '玉米面', fiber: '6.9g / 100g', coverBg: '#FFF3E0', image: svgDataUri('面', '#FFF3E0'), alt: 'Cornmeal' },
          { name: '藜麦', fiber: '7.0g / 100g', coverBg: '#E1F5FE', image: svgDataUri('藜', '#E1F5FE'), alt: 'Quinoa' },
        ],
      },
      坚果: {
        featured: [
          { name: '奇亚籽', fiber: '34.4g / 100g', coverBg: '#F3E5F5', image: svgDataUri('奇', '#F3E5F5'), alt: 'Chia seeds', favorite: false },
        ],
        more: [
          { name: '杏仁', fiber: '12.5g / 100g', coverBg: '#FFF3E0', image: svgDataUri('杏', '#FFF3E0'), alt: 'Almond' },
          { name: '核桃', fiber: '6.7g / 100g', coverBg: '#FEF9E7', image: svgDataUri('核', '#FEF9E7'), alt: 'Walnut' },
          { name: '腰果', fiber: '3.3g / 100g', coverBg: '#E8FDF0', image: svgDataUri('腰', '#E8FDF0'), alt: 'Cashew' },
          { name: '花生', fiber: '8.5g / 100g', coverBg: '#E1F5FE', image: svgDataUri('花', '#E1F5FE'), alt: 'Peanut' },
        ],
      },
    },
  };
}

module.exports = { getFiberCatalog };

