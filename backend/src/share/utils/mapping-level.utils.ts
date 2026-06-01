export function mapLevelToDescription(level: number): string {
  switch (level) {
    case 1:
      return 'A1';
    case 2:
      return 'A2';
    case 3:
      return 'B1';
    case 4:
      return 'B2';
    case 5:
      return 'C1';
    default:
      return 'Unknown';
  }
}
