import networkx as nx


def _resolve_nodes(graph: nx.MultiDiGraph, identifier: str) -> list[dict]:
    """Match a symbol identifier against graph nodes by qualified_name, suffix, file, or name."""
    exact_qname = []
    suffix_qname = []
    by_file = []
    by_name = []

    for _, data in graph.nodes(data=True):
        qname = data.get("qualified_name", "")
        file_path = data.get("file", "")
        name = data.get("name", "")

        if qname == identifier:
            exact_qname.append(dict(data))
        elif qname.endswith(f"::{identifier}") or qname.endswith(f".{identifier}"):
            suffix_qname.append(dict(data))
        elif file_path == identifier and data.get("type") == "module":
            by_file.append(dict(data))
        elif name == identifier:
            by_name.append(dict(data))

    return exact_qname or suffix_qname or by_file or by_name


def validate_claims(graph: nx.MultiDiGraph, claims: list[dict]) -> dict:
    """Validate extracted AI claims against the NetworkX architecture graph."""
    validated: list[dict] = []
    supported_count = 0
    contradicted_count = 0
    unknown_count = 0

    for claim in claims:
        source_name = claim["source"]
        target_name = claim["target"]
        claim_type = claim["type"]

        source_nodes = _resolve_nodes(graph, source_name)

        if claim_type == "defined_in":
            if not source_nodes:
                unknown_count += 1
                validated.append(
                    {
                        **claim,
                        "status": "unknown",
                        "evidence": f"Symbol '{source_name}' was not found in the analysed graph.",
                    }
                )
                continue

            matched = [n for n in source_nodes if n["file"] == target_name or n["file"].endswith(f"/{target_name}")]
            if matched:
                supported_count += 1
                validated.append(
                    {
                        **claim,
                        "status": "supported",
                        "evidence": f"{matched[0]['qualified_name']} is defined in {matched[0]['file']} (lines {matched[0]['start_line']}-{matched[0]['end_line']}).",
                    }
                )
            else:
                contradicted_count += 1
                actual_files = ", ".join(sorted({n["file"] for n in source_nodes}))
                validated.append(
                    {
                        **claim,
                        "status": "contradicted",
                        "evidence": f"'{source_name}' is defined in {actual_files}, not {target_name}.",
                    }
                )
            continue

        target_nodes = _resolve_nodes(graph, target_name)
        if not source_nodes or not target_nodes:
            unknown_count += 1
            missing = source_name if not source_nodes else target_name
            validated.append(
                {
                    **claim,
                    "status": "unknown",
                    "evidence": f"'{missing}' was not found in the analysed graph.",
                }
            )
            continue

        found_edge = None
        for src in source_nodes:
            for tgt in target_nodes:
                if graph.has_edge(src["id"], tgt["id"]):
                    for _, edge_data in graph.get_edge_data(src["id"], tgt["id"]).items():
                        if edge_data.get("type") == claim_type:
                            found_edge = (src, tgt, edge_data)
                            break
                if found_edge:
                    break
            if found_edge:
                break

        if found_edge:
            src, tgt, edge_data = found_edge
            supported_count += 1
            validated.append(
                {
                    **claim,
                    "status": "supported",
                    "evidence": f"{src['qualified_name']} {claim_type} {tgt['qualified_name']} ({edge_data.get('file')}:{edge_data.get('line')}).",
                }
            )
        elif claim_type in {"inherits", "contains"}:
            contradicted_count += 1
            validated.append(
                {
                    **claim,
                    "status": "contradicted",
                    "evidence": f"Graph contradicts '{claim_type}' from {source_nodes[0]['qualified_name']} to {target_nodes[0]['qualified_name']}.",
                }
            )
        else:
            unknown_count += 1
            validated.append(
                {
                    **claim,
                    "status": "unknown",
                    "evidence": f"No static '{claim_type}' edge found between {source_nodes[0]['qualified_name']} and {target_nodes[0]['qualified_name']} (absent edge is unverified).",
                }
            )

    total = len(validated)
    if contradicted_count > 0:
        overall_status = "contradicted"
    elif supported_count > 0 and unknown_count == 0:
        overall_status = "verified"
    elif supported_count > 0:
        overall_status = "partial"
    else:
        overall_status = "unverified"

    return {
        "claims": validated,
        "summary": {
            "total": total,
            "supported": supported_count,
            "contradicted": contradicted_count,
            "unknown": unknown_count,
            "status": overall_status,
        },
    }
