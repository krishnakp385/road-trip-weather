import { describe, expect, it } from "vitest";
import { proximityBonus } from "./geocode";
import { buildLabel, cleanPlaceName, isCityName, localityFromReverse, scoreFeature } from "./places";

describe("place names", () => {
  it("turns townships into the name people drive through", () => {
    expect(cleanPlaceName("Ann Arbor Charter Township")).toBe("Ann Arbor");
    expect(cleanPlaceName("New Buffalo Township")).toBe("New Buffalo");
    expect(isCityName("Kalamazoo")).toBe(true);
    expect(isCityName("Parma Township")).toBe(false);
  });

  it("ranks a city above a school with the same name", () => {
    const query = "Troy, MI";
    const city = scoreFeature(
      { name: "Troy", state: "Michigan", countrycode: "US", osm_key: "place", osm_value: "city" },
      query,
    );
    const school = scoreFeature(
      { name: "Troy High School", city: "Troy", state: "Michigan", countrycode: "US", osm_key: "amenity", osm_value: "school" },
      query,
    );
    expect(city).toBeGreaterThan(school);
    expect(buildLabel({ name: "Chicago", state: "Illinois", countrycode: "US", osm_key: "place", osm_value: "city" })).toBe(
      "Chicago, IL",
    );
  });

  it("keeps Chicago ahead of a nearby street that shares the name", () => {
    const city = scoreFeature(
      { name: "Chicago", state: "Illinois", countrycode: "US", osm_key: "place", osm_value: "city" },
      "Chicago",
    );
    const road = scoreFeature(
      { name: "Chicago Road", city: "Troy", state: "Michigan", countrycode: "US", osm_key: "highway", osm_value: "residential" },
      "Chicago",
    );
    const troy = { lat: 42.6, lon: -83.15 };
    const cityTotal = city + proximityBonus(41.88, -87.63, troy);
    const roadTotal = road + proximityBonus(42.58, -83.14, troy);
    expect(cityTotal).toBeGreaterThan(roadTotal);
  });

  it("does not label a highway point with the name of a road", () => {
    const place = localityFromReverse({
      name: "West Bleck Road",
      city: "West Bleck Road",
      county: "LaPorte",
      state: "Indiana",
      countrycode: "US",
    });
    expect(place.name).toBe("LaPorte");
    expect(place.region).toBe("IN");
    expect(place.isCity).toBe(false);
  });
});
