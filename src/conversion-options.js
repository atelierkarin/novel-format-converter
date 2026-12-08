export function getConversionOptions() {
  return {
    pageBreak: document.getElementById('page-break').value,
    pageBreakText: document.getElementById('separator').value,
    chapter: document.getElementById('chapter').value
  };
}
