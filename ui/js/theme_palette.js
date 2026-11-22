/**
 * theme_palette.js — Moody / Depressing Cyberpunk Night Palette for IntelliRoute EMS
 * Plug-and-play: override via window.IntelliRoute.loadTheme(jsonPalette) or drop theme_palette.json.
 * Grounded in Lospec "Cyberpunk Neons" + "Neon Dawn" + reference rainy-night pixel city art.
 */
(function (root) {
  "use strict";
  root.IntelliRoute = root.IntelliRoute || {};

  const DEFAULT_THEME = {
    name: "Tactical Sector Rainy Cyberpunk Night",
    // Ground & atmosphere (75-85% desaturated slate/indigo shadows)
    skyTop:       "#070913",
    skyMid:       "#0E1326",
    skyHorizon:   "#19203A",
    skylineFar:   "#12182D",
    skylineNear:  "#1B223B",
    groundBase:   "#101320",
    groundPatch:  "#141828",
    groundDark:   "#0B0D18",
    parkGrass:    "#122429",
    parkGrassLit: "#183338",
    parkPath:     "#1E2538",
    campusPlaza:  "#1C2133",
    campusTile:   "#242B42",

    // Oued El Harrach River (dark polluted cyber-indigo with neon sheen)
    riverDeep:    "#071222",
    riverMid:     "#0B1C32",
    riverShore:   "#1A2236",
    riverFoam:    "#234D66",
    riverSheen:   "#1D6F8A",

    // Roads & Curbs (wet dark asphalt)
    asphaltMain:  "#1C2130",
    asphaltSec:   "#181C2A",
    asphaltDark:  "#121521",
    asphaltWet:   "#232A3E",
    curbLight:    "#363F57",
    curbDark:     "#23293B",
    sidewalk:     "#262C40",
    sidewalkDark: "#1B2030",
    laneDash:     "#4B5878",
    laneYellow:   "#9E7B2F",
    crosswalk:    "#3E4A66",
    railBed:      "#151822",
    railSteel:    "#3A445C",
    tramTrack:    "#1F3A4D",
    tramGlow:     "#00D2C6",

    // Moody Cyberpunk Architectural Palettes (Wall / Shade / Roof / Accent)
    districts: {
      cbd_towers: [
        { wall: "#1D243B", shade: "#131829", roof: "#27314F", trim: "#00E5D4", win: "#38F2E6" },
        { wall: "#241D38", shade: "#171226", roof: "#31274D", trim: "#E62A76", win: "#F06292" },
        { wall: "#1B2838", shade: "#121B26", roof: "#26374D", trim: "#4CC9F0", win: "#80E5FF" },
        { wall: "#21263A", shade: "#161926", roof: "#2E3550", trim: "#9D4EDD", win: "#C77DFF" }
      ],
      sorecal_slabs: [
        { wall: "#2C2B3D", shade: "#1D1C2B", roof: "#3A3850", trim: "#C97D3C", win: "#FFB74D" },
        { wall: "#2F2638", shade: "#1F1926", roof: "#3E324A", trim: "#B5486A", win: "#F48FB1" },
        { wall: "#242F3B", shade: "#182029", roof: "#313F4F", trim: "#388E8C", win: "#80CBC4" },
        { wall: "#302D38", shade: "#201E26", roof: "#403C4A", trim: "#B89B4B", win: "#FFE082" }
      ],
      transit_market: [
        { wall: "#2A1F36", shade: "#1B1324", roof: "#392A4A", trim: "#FF3B7F", win: "#FF9E2C" },
        { wall: "#1E263A", shade: "#131926", roof: "#2A3550", trim: "#00F0D8", win: "#FFD166" },
        { wall: "#312233", shade: "#211622", roof: "#422E45", trim: "#FF8C42", win: "#FFBE55" },
        { wall: "#222038", shade: "#161426", roof: "#302D4E", trim: "#B5179E", win: "#56CFE1" }
      ],
      cite_5_juillet: [
        { wall: "#242A3B", shade: "#181C29", roof: "#323A52", trim: "#4EA8DE", win: "#FFD580" },
        { wall: "#2B263B", shade: "#1D1929", roof: "#3B3450", trim: "#C77DFF", win: "#F6BD60" },
        { wall: "#212E36", shade: "#151E24", roof: "#2D3E4A", trim: "#48BFE3", win: "#A8E6CF" }
      ],
      usthb_campus: [
        { wall: "#2B3245", shade: "#1D2230", roof: "#3C455E", trim: "#00D4C8", win: "#72EFDD" },
        { wall: "#272E40", shade: "#1A1F2C", roof: "#353E54", trim: "#5E60CE", win: "#A2D2FF" }
      ],
      riverfront: [
        { wall: "#262530", shade: "#191821", roof: "#333140", trim: "#D97724", win: "#F4A261" },
        { wall: "#20242E", shade: "#15181F", roof: "#2C3240", trim: "#5C7C99", win: "#E9C46A" },
        { wall: "#2B2229", shade: "#1C161B", roof: "#3A2E38", trim: "#C84B31", win: "#F2A65A" }
      ]
    },

    // Neon accents & emissives
    neonCyan:     "#00F5D4",
    neonMagenta:  "#FF2A85",
    neonAmber:    "#FF9F1C",
    neonViolet:   "#9D4EDD",
    neonMint:     "#38EF7D",
    neonRed:      "#FF2E4C",
    neonBlue:     "#3A86FF",
    sodiumGlow:   "#FFAE42",
    outlineInk:   "#090B12",

    // Hospitals & EMS
    hospWall:     "#CBD5E1",
    hospShade:    "#8896AB",
    hospRoof:     "#E2E8F0",
    hospCross:    "#FF2A55",
    stationWall:  "#33252C",
    stationRoof:  "#4A323C",
    stationTrim:  "#FF4D4D",

    // Telemetry & Ghost-Twin Duel
    adaptiveCyan: "#00F5D4",
    adaptiveRoute:"#00E5B8",
    ghostCrimson: "#FF2A85",
    ghostRoute:   "#D91B60",
    incidentCrit: "#FF2E4C",
    incidentUrg:  "#FFAE19",
    incidentMin:  "#38EF7D",

    // Civilian vehicle muted cyber-night palettes
    civCars: [
      { body: "#5E3B76", roof: "#7B5299", shade: "#3B244D" },
      { body: "#2D5D7B", roof: "#417CA1", shade: "#1B3B50" },
      { body: "#7D3C4F", roof: "#A3526A", shade: "#4F2431" },
      { body: "#326B64", roof: "#488E85", shade: "#1E4540" },
      { body: "#806135", roof: "#A8824A", shade: "#523D20" },
      { body: "#454D66", roof: "#616B8A", shade: "#2B3042" }
    ]
  };

  root.IntelliRoute.Theme = {
    current: JSON.parse(JSON.stringify(DEFAULT_THEME)),
    defaults: DEFAULT_THEME,
    apply(customJson) {
      if (!customJson || typeof customJson !== "object") return this.current;
      this.current = Object.assign({}, DEFAULT_THEME, customJson);
      if (customJson.districts) {
        this.current.districts = Object.assign({}, DEFAULT_THEME.districts, customJson.districts);
      }
      return this.current;
    }
  };
})(window);
