# GeoScene PrintingTools GP Service API Reference

## Endpoint

```
POST https://www.geosceneonline.cn/server/rest/services/Utilities/PrintingTools/GPServer/Export%20Web%20Map%20Task/execute
```

## Execution Type

`esriExecutionTypeSynchronous` — results are returned immediately in the response.

## Parameters

| Parameter | Direction | Type | Required | Default | Description |
|---|---|---|---|---|---|
| Web_Map_as_JSON | Input | GPString | Yes | - | Full web map specification as JSON string |
| Format | Input | GPString | No | PDF | Output format: JPG, PNG, PNG32, PDF, SVG, EPS, GIF, TIFF |
| Layout_Template | Input | GPString | No | MAP_ONLY | Layout template name. Common: "A4 Landscape", "A4 Portrait", "A3 Landscape", "MAP_ONLY" |
| Layout_Item_ID | Input | GPString | No | - | Specific layout item ID (advanced) |
| Output_File | Output | GPDataFile | - | - | Response contains `value.url` pointing to the exported file |

## Web Map as JSON Structure

```json
{
  "operationalLayers": [...],
  "mapOptions": {
    "extent": {...},
    "spatialReference": {...},
    "showAttribution": true
  },
  "exportOptions": {
    "dpi": 96
  },
  "layoutOptions": {
    "titleText": "Map Title",
    "authorText": "",
    "copyrightText": "",
    "customTextElements": [{"date": "2026/6/9"}],
    "elementOverrides": {
      "North Arrow": {"visible": true}
    },
    "legendOptions": {
      "operationalLayers": [{"id": "layer-id"}]
    }
  }
}
```

## Layer Types

### WebTiledLayer

For WMTS tile services (basemaps, etc.):

```json
{
  "type": "WebTiledLayer",
  "urlTemplate": "https://basemaps.example.com/t/vec_w/wmts?...&TILEMATRIX={level}&TILEROW={row}&TILECOL={col}",
  "id": "basemap-layer-id",
  "title": "Basemap Title",
  "opacity": 1,
  "minScale": 0,
  "maxScale": 0
}
```

### FeatureLayer

For FeatureServer layers with optional renderer:

```json
{
  "id": "feature-layer-id",
  "title": "Layer Title",
  "url": "https://server.example.com/server/rest/services/Hosted/ServiceName/FeatureServer/0",
  "layerType": "ArcGISFeatureLayer",
  "layerDefinition": {
    "drawingInfo": {
      "renderer": {
        "type": "uniqueValue",
        "field1": "field_name",
        "defaultSymbol": { ... },
        "uniqueValueInfos": [
          {"label": "Category A", "symbol": { ... }, "value": "Category A"}
        ]
      }
    }
  },
  "opacity": 1,
  "minScale": 0,
  "maxScale": 0
}
```

## Common Issues

### Invalid Token

If the FeatureServer requires authentication, do NOT include a `"token"` field in the layer definition.
Instead, append `?token=...` to the `url` field. However, most hosted FeatureServers are public
and the PrintingTools GP task does not propagate tokens correctly.

**Solution**: First test the FeatureServer URL directly with `?f=json`. If it returns data without
a token, remove all token references from the Web Map JSON.

### Failed to create layer from service

This error usually means:
1. The FeatureServer URL is inaccessible (check with a direct GET request)
2. The token is invalid or expired (test with `?f=json&token=...`)
3. The FeatureServer is not publicly shared

### Output File URL Format

Output URLs follow this pattern:
```
https://product.geosceneonline.cn/server/rest/directories/geosceneoutput/Utilities/PrintingTools_GPServer/_ags_{uuid}.{ext}
```

The output file is temporarily available; download it immediately.

## Layout Template Options

Common templates available on GeoScene Online:
- `MAP_ONLY` — Map only, no layout elements (default)
- `A4 Landscape` — A4 landscape with title, legend, scale bar, north arrow
- `A4 Portrait` — A4 portrait orientation
- `A3 Landscape` — A3 landscape, larger format
- `Letter ANSI A Landscape` — US Letter landscape
- `Letter ANSI A Portrait` — US Letter portrait
