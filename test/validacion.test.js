const assert = require('node:assert/strict');
const test = require('node:test');

const { validarCedula, validarRuc } = require('../validacion');

const cedulasValidas = [
  '1712345675',
  '1700102039',
  '1804455663',
  '0109988774',
  '2212345678',
  '0500123492',
];

const cedulasInvalidas = [
  '1712345670',
  '0012345675',
  '2512345675',
  '1762345675',
  '171234567',
  '17123456755',
  '17123456X5',
];

const rucsValidos = [
  '1790085783001',
  '1760001040001',
  '1790001237001',
  '0991122338001',
  '0162345670001',
  '1712345675001',
  '1700102039001',
];

const rucsInvalidos = [
  'AR1234567',
  '5790185783001',
  '4750185783001',
  '17900857A3001',
  '179008578300',
  '17900857830011',
  '9990085783001',
  '1790001239001',
  '1790001237000',
  '1770085783001',
];

test('validarCedula acepta cedulas ecuatorianas validas', () => {
  for (const numero of cedulasValidas) {
    assert.equal(validarCedula(numero), true, numero);
  }
});

test('validarCedula rechaza cedulas ecuatorianas invalidas', () => {
  for (const numero of cedulasInvalidas) {
    assert.equal(validarCedula(numero), false, numero);
  }
});

test('validarRuc acepta RUC ecuatorianos validos', () => {
  for (const numero of rucsValidos) {
    assert.equal(validarRuc(numero), true, numero);
  }
});

test('validarRuc rechaza RUC ecuatorianos invalidos', () => {
  for (const numero of rucsInvalidos) {
    assert.equal(validarRuc(numero), false, numero);
  }
});
