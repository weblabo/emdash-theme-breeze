import BookBlock from "../../components/BookBlock.astro";
import CalloutBlock from "../../components/CalloutBlock.astro";
import CharacterBuildBlock from "../../components/CharacterBuildBlock.astro";
import CharacterHeaderBlock from "../../components/CharacterHeaderBlock.astro";
import GadgetBlock from "../../components/GadgetBlock.astro";
import LinkCardBlock from "../../components/LinkCardBlock.astro";
import ToggleBlock from "../../components/ToggleBlock.astro";

export const blockComponents = {
	book: BookBlock,
	callout: CalloutBlock,
	characterBuild: CharacterBuildBlock,
	characterHeader: CharacterHeaderBlock,
	gadget: GadgetBlock,
	linkCard: LinkCardBlock,
	toggle: ToggleBlock,
};
