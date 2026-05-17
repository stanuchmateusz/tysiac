# UI Redesign - Implementation Guide

## Quick Start

To see the new design in action:

1. **Start the development server**
   ```bash
   make dev
   ```
   Frontend runs at: http://localhost:5173

2. **Create a game in Standard mode** (2-3 players)
   - The score display now works correctly for individual players
   - Look at the header to see the new glassmorphic score cards

3. **Create a game in Siadany mode** (4 players, 2x2 teams)
   - Team-based scoring display with proper labels
   - Consistent styling with Standard mode

## What Changed

### Visual Changes
- **Header**: New glassmorphic score badges with game-mode awareness
- **Score Modal**: Redesigned table with better colors and spacing
- **Round Summary**: Modern glassmorphism design with card-style sections
- **End Game Modal**: Redesigned with game-mode-aware messages
- **Overall Theme**: Unified dark glassmorphism aesthetic

### Functional Changes
- Score display now correctly handles both game modes
- Labels adapt: "Nasza drużyna" (Siadany) vs "Player Name" (Standard)
- Opponent display: "Przeciwnicy" (Siadany) vs "Pozostali" (Standard)
- Colors remain consistent across all components

## Component Details

### ScoreDisplay.tsx (NEW)
Location: `GameClient/src/components/ScoreDisplay.tsx`

Shows current round scores with game-mode awareness:
```tsx
<ScoreDisplay gameCtx={gameCtx} gameUserCtx={gameUserCtx} />
```

### Enhanced TableHeader
- Glasmorphic betting and trump suit displays
- Integrated ScoreDisplay component
- Better responsive behavior

### ScoreTable.tsx
Now accepts `gameMode` parameter:
```tsx
<ScoreTable gameUserCtx={gameUserCtx} gameMode={gameMode} />
```

Charts and tables adapt labels based on game mode.

### Modals
All modals now accept `gameMode` for proper context:
```tsx
<EndGameModal 
  gameMode={gameCtx?.gameMode}
  gameUserCtx={gameUserCtx}
  open={showEndGameModal}
  onLeave={handleLeaveRoom}
/>
```

## CSS Classes & Theme

### New Theme Variables (theme.css)
```css
--score-my-bg: Cyan tinted background
--score-my-border: Cyan tinted border
--score-opp-bg: Orange tinted background
--score-opp-border: Orange tinted border
```

### Glassmorphism Classes
- `.glass-card` - Basic card with blur effect
- `.glass-header` - Header with gradient + blur
- `.glass-modal` - Modal with full glassmorphism
- `.score-badge-my` - Personal score styling
- `.score-badge-opp` - Opponent score styling

## Testing Checklist

### Standard Mode (2-3 players)
- [ ] Header shows individual player score on the left
- [ ] Header shows "Pozostali" (Others) score on the right
- [ ] Score modal displays individual scores
- [ ] End game modal shows player-specific messaging
- [ ] Round summary modal displays correctly
- [ ] Colors are consistent throughout

### Siadany Mode (4 players)
- [ ] Header shows "Nasza drużyna" score
- [ ] Header shows "Przeciwnicy" score
- [ ] Score modal displays team-based table
- [ ] End game modal shows team-specific messaging
- [ ] Round summary modal displays team information
- [ ] Colors match the team design

### Glassmorphism Effects
- [ ] Background blur effect visible (backdrop-filter)
- [ ] Semi-transparent cards look correct
- [ ] Borders have proper glass effect color
- [ ] Hover effects work smoothly
- [ ] No visual glitches on different screen sizes

## Browser Support
The glassmorphism effects use:
- `backdrop-filter` (Chromium 76+, Firefox 103+, Safari 9+)
- Includes `-webkit-` prefix for compatibility

## Performance Notes
- Backdrop blur effects are optimized
- Only applied to visible modals
- Smooth 60fps transitions
- No significant performance impact on game logic

## Troubleshooting

### Scores not showing in Standard mode
- Check that `gameMode` is being passed correctly
- Verify backend returns proper `GameUserContext` structure

### Glasmorphism not visible
- Ensure theme.css is imported in main.tsx
- Check browser compatibility for `backdrop-filter`
- Try disabling browser hardware acceleration temporarily

### Modal styling issues
- Clear browser cache and reload
- Verify Tailwind CSS is processing all files
- Check that both theme.css and Tailwind are loaded

## Next Steps for Future Enhancement
1. Create additional reusable glass components
2. Add score update animations
3. Implement dark/light mode toggle
4. Add keyboard navigation improvements
5. Create mobile-optimized layouts
6. Add accessibility features (ARIA labels)
