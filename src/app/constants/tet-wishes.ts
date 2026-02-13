/**
 * Vietnamese Lunar New Year (Tết) good luck wishes.
 * Used in the result banner when a player opens an envelope.
 * About 20 longer, traditional wishes.
 */
export const TET_WISHES: readonly string[] = [
  'Chúc ông bà phúc như đông hải, thọ tỷ nam sơn',
  'Chúc gia đình năm mới an khang thịnh vượng, vạn sự như ý',
  'Năm mới chúc cả nhà sức khỏe dồi dào, tấn tài tấn lộc',
  'Cung chúc tân xuân, sung túc quanh năm, phúc lộc đầy nhà',
  'Chúc mừng năm mới, công việc thuận lợi, làm ăn phát đạt',
  'Xuân an khang đức tài như ý, niên niên hữu dư',
  'Chúc năm mới vạn sự cát tường, tam dương khai thái',
  'Ngũ phúc lâm môn, tứ thời bình an, đại cát đại lợi',
  'Chúc cả nhà đoàn viên hạnh phúc, sum vầy ấm no',
  'Năm mới phát tài phát lộc, tiền vô như nước',
  'Chúc ông bà bố mẹ trường thọ khang ninh, con cháu đề huề',
  'Xuân về Tết đến, chúc mọi nhà vui vẻ hạnh phúc',
  'Cung hỉ phát tài, kim ngọc mãn đường, lộc lá đầy nhà',
  'Chúc năm mới sức khỏe vô biên, công thành danh toại',
  'Tân niên đại cát, vạn sự hanh thông, thuận buồm xuôi gió',
  'Chúc gia đạo hưng long, tài lộc hanh thông bốn mùa',
  'Phúc thọ song toàn, bách niên giai lão, an khang mỗi ngày',
  'Năm mới thắng lợi mới, đầu xuân gặp lộc, cuối năm no đủ',
  'Chúc xuân an khang, vạn điều như ý, mã đáo thành công',
  'Đại cát đại lợi đại phát tài, cát tường như ý cả năm',
];

/** Returns a random Tet wish from the list. */
export function getRandomTetWish(): string {
  const i = Math.floor(Math.random() * TET_WISHES.length);
  return TET_WISHES[i];
}
