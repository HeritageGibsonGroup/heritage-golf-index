// Starting course data. The admin adds it to the database with one click the first time the app runs.
// 18-hole and 9-hole ratings and slopes from the Heritage Golf Club scorecard (Front = holes 1-9, Back = 10-18).
export const HERITAGE = {
  id: "heritage",
  name: "Heritage Golf Club",
  pars: [5, 4, 4, 4, 3, 5, 4, 3, 4, 4, 4, 3, 4, 5, 4, 4, 3, 5],
  hcp: [15, 1, 13, 3, 9, 11, 5, 17, 7, 4, 14, 16, 8, 6, 2, 12, 18, 10],
  tees: [
    { name: "Black", yards: 6915, rating: 73.2, slope: 132, fRating: 36.5, fSlope: 126, bRating: 36.7, bSlope: 137 },
    { name: "Black and Blue", yards: 6738, rating: 72.4, slope: 131, fRating: 36.2, fSlope: 125, bRating: 36.2, bSlope: 136 },
    { name: "Blue", yards: 6524, rating: 71.4, slope: 129, fRating: 35.6, fSlope: 124, bRating: 35.8, bSlope: 133 },
    { name: "Blue and White", yards: 6302, rating: 70.4, slope: 127, fRating: 35.2, fSlope: 123, bRating: 35.2, bSlope: 131 },
    { name: "White", yards: 6122, rating: 69.4, slope: 126, fRating: 34.5, fSlope: 122, bRating: 34.9, bSlope: 130 },
    { name: "White and Gold", yards: 5926, rating: 68.3, slope: 124, fRating: 34.0, fSlope: 121, bRating: 34.3, bSlope: 127 },
    { name: "Gold", yards: 5684, rating: 67.1, slope: 120, fRating: 33.6, fSlope: 118, bRating: 33.5, bSlope: 122 },
    { name: "Gold/Red Hybrid", yards: 5264, rating: 65.8, slope: 114, fRating: 32.9, fSlope: 112, bRating: 32.9, bSlope: 116 },
    { name: "Red", yards: 4977, rating: 64.1, slope: 111, fRating: 31.9, fSlope: 110, bRating: 32.2, bSlope: 112,
      // the Red tees have their own stroke indexes; every other tee uses the course's
      hcp: [7, 17, 13, 3, 9, 1, 5, 15, 11, 8, 10, 16, 2, 4, 6, 14, 18, 12] },
    // women's ratings from GHIN (same tees and yardages as the men's; par 72)
    { name: "Blue (Women)", yards: 6524, rating: 77.5, slope: 138, fRating: 38.7, fSlope: 136, bRating: 38.8, bSlope: 139 },
    { name: "White (Women)", yards: 6122, rating: 75.5, slope: 134, fRating: 37.7, fSlope: 131, bRating: 37.8, bSlope: 136 },
    { name: "White and Gold (Women)", yards: 5926, rating: 74.2, slope: 131, fRating: 37.1, fSlope: 129, bRating: 37.1, bSlope: 133 },
    { name: "Gold (Women)", yards: 5684, rating: 72.8, slope: 128, fRating: 36.5, fSlope: 126, bRating: 36.3, bSlope: 129 },
    { name: "Gold/Red Hybrid (Women)", yards: 5264, rating: 70.6, slope: 121, fRating: 35.2, fSlope: 119, bRating: 35.4, bSlope: 123 },
    { name: "Red (Women)", yards: 4977, rating: 68.5, slope: 116, fRating: 34.0, fSlope: 112, bRating: 34.5, bSlope: 120,
      hcp: [7, 17, 13, 3, 9, 1, 5, 15, 11, 8, 10, 16, 2, 4, 6, 14, 18, 12] },
  ],
};
export const HOME_COURSE_ID = "heritage";
