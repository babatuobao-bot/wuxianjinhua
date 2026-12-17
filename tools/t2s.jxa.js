// 繁体转简体：调用 macOS 自带的 ICU 转换（Hant-Hans）。
// 用法：osascript -l JavaScript tools/t2s.jxa.js 输入文件 输出文件
// 由 tools/build_text.py 调用，一般不需要单独运行。
ObjC.import('Foundation');

function run(argv) {
  var inPath = argv[0];
  var outPath = argv[1];
  var s = $.NSString.stringWithContentsOfFileEncodingError(inPath, $.NSUTF8StringEncoding, null);
  if (!s || s.isNil()) { throw new Error('读不到输入文件：' + inPath); }
  var t = s.stringByApplyingTransformReverse('Hant-Hans', false);
  var ok = t.writeToFileAtomicallyEncodingError(outPath, true, $.NSUTF8StringEncoding, null);
  if (!ok) { throw new Error('写不了输出文件：' + outPath); }
  return 'ok';
}
