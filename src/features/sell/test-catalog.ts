import type { Catalog } from '../../domain/api';

export const testCatalog = (): Catalog => ({
  settings: { shopName: 'ร้านทดสอบ', promptpayId: '0899999999', dayCutoff: '04:00', warnMin: 5, lateMin: 10, points: { on: true, earnPer: 1000, redeemPoints: 100, redeemValue: 5000 } },
  devices: [{ id: 'main', name: 'แท็บเล็ต', isMain: true }, { id: 'phone', name: 'มือถือ', isMain: false }],
  categories: [{ id: 'tea', name: 'ชา', sort: 0 }],
  products: [
    { id: 'thai', categoryId: 'tea', name: 'ชาไทย', price: 4500, soldOut: false, imageId: null, sort: 0, optionGroupIds: ['sweet', 'top'] },
    { id: 'green', categoryId: 'tea', name: 'ชาเขียว', price: 4500, soldOut: true, imageId: null, sort: 1, optionGroupIds: [] },
  ],
  optionGroups: [
    { id: 'sweet', name: 'ความหวาน', required: true, maxSelect: 1, defaultOptionIds: ['s100'], sort: 0 },
    { id: 'top', name: 'ท็อปปิ้ง', required: false, maxSelect: 2, defaultOptionIds: [], sort: 1 },
  ],
  options: [
    { id: 's50', groupId: 'sweet', name: 'หวาน 50%', priceDelta: 0, soldOut: false, sort: 0 },
    { id: 's100', groupId: 'sweet', name: 'หวาน 100%', priceDelta: 0, soldOut: false, sort: 1 },
    { id: 'pearl', groupId: 'top', name: 'ไข่มุก', priceDelta: 1000, soldOut: false, sort: 0 },
    { id: 'jelly', groupId: 'top', name: 'เยลลี่', priceDelta: 1000, soldOut: false, sort: 1 },
    { id: 'cream', groupId: 'top', name: 'ครีมชีส', priceDelta: 2000, soldOut: false, sort: 2 },
    { id: 'pudding', groupId: 'top', name: 'พุดดิ้ง', priceDelta: 1500, soldOut: true, sort: 3 },
  ],
  bestSellers: [],
});
