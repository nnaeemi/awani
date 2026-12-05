// /book: the three prototype directions side by side.

import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { DIRECTIONS } from './directions';
import './woven-book.scss';

export default function BookIndex() {
  return (
    <div className="wb-index">
      <Helmet>
        <title>The Woven Book, prototypes | AWANI</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
      </Helmet>
      <p className="wb-kicker">Prototype, not public</p>
      <h1>The Woven Book</h1>
      <p>Three directions for the same book. Open each on your phone, turn a few pages, unfold a garment, and pick what feels right. Mix them with the Tune button.</p>
      <ul>
        {DIRECTIONS.map((d) => (
          <li key={d.id}>
            <Link to={`/book/${d.id}`}>
              <span className="wb-index-letter">{d.id.toUpperCase()}</span>
              <span className="wb-index-name">{d.name}</span>
              <span className="wb-index-summary">{d.summary}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
