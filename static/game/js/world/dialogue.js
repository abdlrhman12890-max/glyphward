// Spoken-scene scripts. Each line: speaker name, chip color, and the subtitle text.
// Voices (for the recorded samples): ALDEBARAN is deep, slow, grinding stone;
// ZAYD is young, bright, defiant. E / J advances, Q or Esc skips the scene.
export const SCRIPTS = {
  caesar_intro: [
    { who: 'ALDEBARAN', color: '#f2b45a', text: 'Another pilgrim climbs to the turning.', ar: 'حاج تاني بيطلع للدوران.' },
    { who: 'ZAYD', color: '#8fe8ff', text: 'I hear the city still turns beneath the dust.', ar: 'سمعت إن المدينة لسه بتدور تحت التراب.' },
    { who: 'ALDEBARAN', color: '#f2b45a', text: 'The turning took my hands. The cipher took my city.', ar: 'الدوران خد إيديا. والشيفرة خدت مدينتي.' },
    { who: 'ALDEBARAN', color: '#f2b45a', text: 'It left me the rings and a door to hold.', ar: 'سابتلي الحلقات وباب أسنده.' },
    { who: 'ALDEBARAN', color: '#f2b45a', text: 'They never met a blade that opens doors.', ar: 'عمرهم ما قابلوا نصل بيفتح أبواب.' },
  ],
  multiplicative_intro: [
    { who: 'ALGOL', color: '#ff7a3c', text: 'Another spark falls into the furnace. Every number that enters me comes out multiplied.', ar: 'شرارة تانية بتقع في الفرن. كل رقم يدخلني بيطلع مضروب.' },
    { who: 'ZAYD', color: '#8fe8ff', text: 'Then I will bring you a number you cannot grow.', ar: 'يبقى هجيبلك رقم ما تقدرش تكبّره.' },
    { who: 'ALGOL', color: '#ff7a3c', text: 'Multiply, and the small becomes mighty. I am the hammer that never tires, little warden.', ar: 'اضرب، والصغير يبقى جبّار. أنا المطرقة اللي مبتتعبش، يا حارس صغير.' },
    { who: 'ZAYD', color: '#8fe8ff', text: 'And if I undo your hammer?', ar: 'وإيه لو فكّيت مطرقتك؟' },
    { who: 'ALGOL', color: '#ff7a3c', text: 'Then take my seal, and the Sovereign will hear your name. Until then, BURN.', ar: 'ساعتها خد ختمي، والسيّد هيسمع اسمك. لحد ما ده يحصل، احترق.' },
  ],
};
